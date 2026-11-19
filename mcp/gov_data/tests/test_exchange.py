"""2차 가공 대기열 교환(exchange) — 파일 모양과 '동시에 처리해도 안 겹치는' 반영 규칙.

DB·네트워크 없이 돈다. store 를 가짜로 바꿔 두고, 반영 단계가
  · 아직 normalized 이고 content_hash 가 그대로일 때만 쓰고
  · 다른 곳이 먼저 처리했으면 조용히 건너뛰는지
를 본다.
"""

from __future__ import annotations

import json

from gov_data.core import exchange, pipeline


class FakeStaging:
    """program_staging 최소 구현 — exchange 가 쓰는 함수만."""

    def __init__(self, rows: dict[tuple[str, str], dict]):
        self.rows = rows  # (source, source_id) → {stage, content_hash, normalized, prev_normalized, refined}
        self.applied: list[tuple[str, str, dict]] = []
        self.published: list[list[tuple[str, str]]] = []
        self.guide_writes: list[tuple[str, dict]] = []
        self.programs: dict[str, dict] = {}

    # 조회
    def staging_select(self, stage, source=None, limit=10, order="collected_at.asc", select="*", recruit=None, extra=None):
        extra = extra or {}
        out = []
        for (src, sid), row in self.rows.items():
            if row.get("stage") != stage:
                continue
            if source and src != source:
                continue
            if extra.get("prev_normalized") == "not.is.null" and not row.get("prev_normalized"):
                continue
            if extra.get("prev_normalized") == "is.null" and row.get("prev_normalized"):
                continue
            out.append({"source": src, "source_id": sid, **row})
        return out[:limit]

    def staging_get(self, source, source_id):
        row = self.rows.get((source, source_id))
        return {"source": source, "source_id": source_id, **row} if row else None

    def programs_live(self, source, ids):
        return {
            sid: {"name": f"지금 실린 {sid}", "summary": "이전 가공"}
            for sid in ids
            if self.rows.get((source, sid), {}).get("stage") == "published"
        }

    # 반영 (조건부 쓰기)
    def staging_apply_refined(self, source, source_id, expected_hash, refined):
        row = self.rows.get((source, source_id))
        if not row or row.get("stage") != "normalized" or row.get("content_hash") != expected_hash:
            return 0
        row["stage"] = "refined"
        row["refined"] = refined
        self.applied.append((source, source_id, refined))
        return 1

    # programs
    def program_get(self, program_id, select="id,guide"):
        row = self.programs.get(program_id)
        return {"id": program_id, "guide": row.get("guide")} if row is not None else None

    def programs_update(self, program_id, fields):
        self.programs.setdefault(program_id, {}).update(fields)
        if "guide" in fields:
            self.guide_writes.append((program_id, fields["guide"]))

    def programs_without_guide(self, limit, category=None):
        return [{"id": pid, "name": "해설 없는 글", "source": "gov24", "source_id": "1"} for pid in list(self.programs)][
            :limit
        ]

    def programs_review_due(self, limit, category=None):
        return []

    def staging_normalized(self, source, ids):
        return {sid: self.rows.get((source, sid), {}).get("normalized") or {} for sid in ids}


def _row(stage="normalized", content_hash="h1", **kw):
    norm = {"source": "gov24", "source_id": "1", "name": "청년 월세 지원", "url": "https://example.go.kr/1"}
    return {"stage": stage, "content_hash": content_hash, "normalized": norm, **kw}


def _install(monkeypatch, fake: FakeStaging):
    for name in (
        "staging_select",
        "staging_get",
        "programs_live",
        "staging_apply_refined",
        "program_get",
        "programs_update",
        "programs_without_guide",
        "programs_review_due",
        "staging_normalized",
    ):
        monkeypatch.setattr(exchange.store, name, getattr(fake, name))
    published: list[list[tuple[str, str]]] = []

    def publish_keys(keys, dry_run=False):
        published.append(list(keys))
        for src, sid in keys:
            row = fake.rows.get((src, sid))
            if row and row.get("stage") == "refined":
                row["stage"] = "published"
        return {"dry_run": dry_run, "counts": {"inserted": len(keys)}, "preview": [], "requested": len(keys)}

    monkeypatch.setattr(pipeline, "publish_keys", publish_keys)
    monkeypatch.setattr(pipeline, "_rules_version", lambda: "rules-v1")
    return published


def _refined(**kw):
    item = {
        "source": "gov24",
        "source_id": "1",
        "content_hash": "h1",
        "summary": "월 20만 원을 12개월 동안 주는 청년 월세 지원이에요.",
        "target": "만 19~34세 무주택 청년",
        "amount": "월 최대 20만 원",
        "apply_method": "복지로 온라인 신청",
        "deadline": "상시",
        "content_html": '<section><p>본문</p><a href="https://example.go.kr/1">정부 사이트 원문 보기</a></section>',
    }
    item.update(kw)
    return item


# ── 내보내기 ────────────────────────────────────────────────
def test_pending_carries_version_tokens_and_evidence(monkeypatch):
    fake = FakeStaging(
        {
            ("gov24", "1"): _row(content_hash="h1"),
            ("gov24", "2"): _row(content_hash="h9", prev_normalized={"source": "gov24", "source_id": "2", "name": "x"}),
        }
    )
    _install(monkeypatch, fake)
    monkeypatch.setattr(exchange.reviews, "reviews_search", lambda *a, **k: {"queries": ["q"], "candidates": []})
    monkeypatch.setattr(exchange.reviews, "blog_total", lambda *a, **k: 1200)
    monkeypatch.setattr(pipeline, "guide_next", lambda limit, category=None, refresh=False: {"items": []})

    payload = exchange.build_pending(limit=10, guides=0)

    assert payload["schema"] == exchange.PENDING_SCHEMA
    assert payload["counts"]["exported"] == 2
    assert payload["counts"]["updates"] == 1
    # 갱신 건이 앞에 오고, 어느 원문을 고친 건지(update_of)와 동시성 토큰(content_hash)이 실린다
    first, second = payload["items"]
    assert first["source_id"] == "2" and first["update_of"]["reason"] == "source"
    assert second["content_hash"] == "h1"
    assert all(it["content_hash"] for it in payload["items"])
    # 피클은 네이버 키가 없다 — 읽을 글을 미리 받아 둔다
    assert second["evidence"]["blog_posts"] == 1200
    assert "reviews" in second["evidence"]
    # 원문은 original 아래에만 (출력과 입력이 섞이지 않게)
    assert second["original"]["url"] == "https://example.go.kr/1"
    assert "summary" not in second


def test_guide_items_carry_current_guide_hash(monkeypatch):
    fake = FakeStaging({})
    _install(monkeypatch, fake)
    monkeypatch.setattr(exchange.reviews, "reviews_search", lambda *a, **k: {"candidates": []})
    monkeypatch.setattr(exchange.reviews, "blog_total", lambda *a, **k: None)

    def guide_next(limit, category=None, refresh=False):
        if not refresh:
            return {"items": [{"id": "p1", "name": "해설 없는 글", "refined": {}, "original": {}}]}
        return {"items": [{"id": "p2", "name": "후기 낡은 글", "guide": {"quick": {"who": "청년"}}, "original": {}}]}

    monkeypatch.setattr(pipeline, "guide_next", guide_next)
    payload = exchange.build_pending(limit=1, guides=5, with_evidence=False)

    missing, stale = payload["guides"]
    assert missing["guide_hash"] is None and missing["reason"] == "missing_guide"
    assert stale["reason"] == "stale_reviews"
    assert stale["guide_hash"] == exchange.fingerprint({"quick": {"who": "청년"}})
    assert stale["guide"] == {"quick": {"who": "청년"}}  # 이어 쓸 현재 해설


# ── 반영 ────────────────────────────────────────────────────
def test_apply_writes_only_while_still_normalized(monkeypatch):
    fake = FakeStaging({("gov24", "1"): _row(content_hash="h1")})
    published = _install(monkeypatch, fake)

    result = exchange.apply_payload({"items": [_refined()], "guides": []})

    assert result["counts"]["applied"] == 1
    assert fake.rows[("gov24", "1")]["stage"] == "published"  # 반영 뒤 바로 공개
    assert fake.applied[0][2]["rules_version"] == "rules-v1"  # 어느 규칙으로 쓴 글인지 남는다
    assert published == [[("gov24", "1")]]


def test_apply_skips_when_claude_desktop_got_there_first(monkeypatch):
    fake = FakeStaging({("gov24", "1"): _row(stage="published", content_hash="h1")})
    published = _install(monkeypatch, fake)

    result = exchange.apply_payload({"items": [_refined()], "guides": []})

    assert result["counts"]["applied"] == 0
    assert result["counts"]["skipped"] == 1
    assert "already_handled" in result["skipped"][0]["why"]
    assert not published  # 덮어쓰지도, 공개하지도 않는다


def test_apply_skips_when_source_changed_after_export(monkeypatch):
    fake = FakeStaging({("gov24", "1"): _row(content_hash="h2")})  # 내보낸 뒤 원문이 바뀜
    _install(monkeypatch, fake)

    result = exchange.apply_payload({"items": [_refined(content_hash="h1")], "guides": []})

    assert result["counts"]["applied"] == 0
    assert "source_changed" in result["skipped"][0]["why"]
    assert fake.rows[("gov24", "1")]["stage"] == "normalized"  # 손대지 않는다


def test_apply_is_idempotent(monkeypatch):
    fake = FakeStaging({("gov24", "1"): _row(content_hash="h1")})
    _install(monkeypatch, fake)
    payload = {"items": [_refined()], "guides": []}

    first = exchange.apply_payload(payload)
    second = exchange.apply_payload(payload)  # 같은 파일을 두 번 넣어도 (워크플로 재실행·재푸시)

    assert first["counts"]["applied"] == 1
    assert second["counts"]["applied"] == 0 and second["counts"]["skipped"] == 1
    assert len(fake.applied) == 1


def test_apply_rejects_bad_input_without_writing(monkeypatch):
    fake = FakeStaging({("gov24", "1"): _row(content_hash="h1")})
    _install(monkeypatch, fake)

    result = exchange.apply_payload(
        {
            "items": [
                _refined(summary=""),  # 필수 항목 누락
                _refined(content_hash=None),  # 어느 원문을 고쳤는지 모름
                _refined(content_html="<script>alert(1)</script>"),  # 규칙 위반
            ]
        }
    )

    assert result["counts"]["applied"] == 0
    assert result["counts"]["errors"] == 3
    assert fake.applied == []
    assert fake.rows[("gov24", "1")]["stage"] == "normalized"


def test_apply_dry_run_touches_nothing(monkeypatch):
    fake = FakeStaging({("gov24", "1"): _row(content_hash="h1")})
    _install(monkeypatch, fake)

    result = exchange.apply_payload({"items": [_refined()]}, dry_run=True)

    assert result["counts"]["applied"] == 1
    assert fake.applied == []
    assert fake.rows[("gov24", "1")]["stage"] == "normalized"


# ── 해설(guide) ─────────────────────────────────────────────
def test_guide_patch_applies_only_when_hash_matches(monkeypatch):
    current = {
        "quick": {"who": "만 19~34세 청년", "amount": "월 20만 원", "when": "상시"},
        "reviews": [{"summary": "옛 후기", "site": "네이버 블로그", "url": "https://blog.example.com/a", "date": "2026-03"}],
    }
    fake = FakeStaging({})
    fake.programs["p1"] = {"guide": current}
    _install(monkeypatch, fake)
    same = exchange.fingerprint(current)
    new_reviews = [
        {"summary": "새 후기", "site": "티스토리", "url": "https://t.example.com/b", "date": "2026-09"}
    ]

    ok = exchange.apply_payload({"guides": [{"program_id": "p1", "guide_hash": same, "guide_patch": {"reviews": new_reviews}}]})
    stale = exchange.apply_payload({"guides": [{"program_id": "p1", "guide_hash": "다른 해설", "guide_patch": {"reviews": new_reviews}}]})

    assert ok["counts"]["guides_applied"] == 1
    assert fake.programs["p1"]["guide"]["quick"] == current["quick"]  # 보낸 칸만 바뀐다
    assert fake.programs["p1"]["guide"]["reviews"] == new_reviews
    assert stale["counts"]["guides_skipped"] == 1
    assert "guide_changed" in stale["guides"]["skipped"][0]["why"]


def test_guide_for_missing_program_is_an_error(monkeypatch):
    fake = FakeStaging({})
    _install(monkeypatch, fake)

    result = exchange.apply_payload({"guides": [{"program_id": "nope", "guide_hash": None, "guide": {"quick": {}}}]})

    assert result["counts"]["guides_errors"] == 1
    assert fake.guide_writes == []


# ── 파일 ────────────────────────────────────────────────────
def test_write_json_is_atomic_and_round_trips(tmp_path):
    path = tmp_path / "queue" / "pending_refine.json"
    payload = {"schema": exchange.PENDING_SCHEMA, "items": [{"a": 1}]}

    written = exchange.write_json(path, payload)

    assert written == path and json.loads(path.read_text(encoding="utf-8"))["items"] == [{"a": 1}]
    assert not (tmp_path / "queue" / "pending_refine.json.tmp").exists()
    assert exchange.read_json(path)["schema"] == exchange.PENDING_SCHEMA


def test_read_json_rejects_foreign_schema(tmp_path):
    path = tmp_path / "other.json"
    path.write_text('{"schema": "something-else"}', encoding="utf-8")
    try:
        exchange.read_json(path)
    except ValueError as e:
        assert "schema" in str(e)
    else:  # pragma: no cover - 방어
        raise AssertionError("다른 schema 를 받아들였다")


# ── 조건부 쓰기가 서버 filter 로 나가는지 (한 요청 = 확인+쓰기) ─────────
def test_staging_apply_refined_filters_on_stage_and_hash(monkeypatch):
    class _Resp:
        status_code = 200

        def __init__(self, payload):
            self._payload = payload

        def json(self):
            return self._payload

    class _Client:
        def __init__(self, payload):
            self.calls = []
            self._payload = payload

        def patch(self, path, params=None, headers=None, json=None):
            self.calls.append({"path": path, "params": params, "headers": headers, "json": json})
            return _Resp(self._payload)

    client = _Client([{"source_id": "1"}])
    monkeypatch.setattr(exchange.store, "_c", lambda: client)
    written = exchange.store.staging_apply_refined("gov24", "1", "h1", {"summary": "s"})

    assert written == 1
    params = client.calls[0]["params"]
    assert params["stage"] == "eq.normalized"  # 다른 곳이 먼저 가져갔으면 0건
    assert params["content_hash"] == "eq.h1"  # 원문이 바뀌었으면 0건
    assert client.calls[0]["json"]["stage"] == "refined"

    empty = _Client([])
    monkeypatch.setattr(exchange.store, "_c", lambda: empty)
    assert exchange.store.staging_apply_refined("gov24", "1", "h1", {}) == 0


def test_staging_apply_refined_refuses_without_hash(monkeypatch):
    monkeypatch.setattr(exchange.store, "_c", lambda: None)
    try:
        exchange.store.staging_apply_refined("gov24", "1", "", {})
    except exchange.store.StoreError:
        pass
    else:  # pragma: no cover - 방어
        raise AssertionError("content_hash 없이 썼다")
