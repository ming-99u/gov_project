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
        self.community: list[dict] = []  # community_posts 행(회원 후기)
        self.summaries: dict[str, list[dict]] = {}  # program_id → 웹 후기 글들
        self.summary_writes: list[dict] = []
        self.curated: dict[tuple[str, str], dict] = {}
        self.curated_writes: list[tuple[str, str, dict]] = []
        self.linked: dict[str, dict] = {}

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

    def staging_count(self, stage, source=None):
        return sum(
            1 for (src, _sid), row in self.rows.items() if row.get("stage") == stage and (not source or src == source)
        )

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

    def programs_with_reviews(self, category=None, limit=1000):
        return [
            r
            for r in self.programs_review_due(limit, category)
            if isinstance(r.get("guide"), dict) and r["guide"].get("reviews")
        ]

    def programs_review_due(self, limit, category=None):
        return []

    def programs_with_guide(self, limit, category=None, order=None):
        return [
            {"id": pid, "name": "해설 있는 글", "source": "gov24", "source_id": "1", "guide": row.get("guide")}
            for pid, row in list(self.programs.items())
            if row.get("guide")
        ][:limit]

    # community_posts (회원 후기 — 025)
    def community_reviews_recent(self, limit=300):
        return list(self.community[:limit])

    def community_reviews_for(self, program_ids, per_program=5):
        out: dict[str, list[dict]] = {}
        for r in self.community:
            pid = r.get("program_id")
            if pid in program_ids and len(out.get(pid) or []) < per_program:
                out.setdefault(pid, []).append(r)
        return out

    def programs_guides(self, ids):
        return {
            pid: {"id": pid, "name": row.get("name"), "status": "published", "guide": row.get("guide")}
            for pid, row in self.programs.items()
            if pid in ids
        }

    # 웹 후기 글 (026·032) — 후기 1건이 글 1건
    def community_summary_rows(self, program_id):
        return list(self.summaries.get(program_id) or [])

    def community_summary_keys_elsewhere(self, keys, program_id):
        return set()

    def community_summary_insert(self, program_id, post, *, program_name=None, program_slug=None):
        self.summary_writes.append({"program_id": program_id, "title": post["title"], "op": "insert"})

    def community_summary_update(self, post_id, post):
        self.summary_writes.append({"post_id": post_id, "title": post["title"], "op": "update"})

    def community_summary_hide(self, post_id):
        self.summary_writes.append({"post_id": post_id, "op": "hide"})

    def staging_normalized(self, source, ids):
        return {sid: self.rows.get((source, sid), {}).get("normalized") or {} for sid in ids}

    # curated_pages
    def curated_get(self, kind, slug):
        row = self.curated.get((kind, slug))
        return {"kind": kind, "slug": slug, **row} if row is not None else None

    def curated_update(self, kind, slug, fields):
        self.curated.setdefault((kind, slug), {}).update(fields)
        self.curated_writes.append((kind, slug, fields))

    def curated_insert(self, rows):
        return len(rows)

    def programs_by_slugs(self, slugs):
        return {s: self.linked[s] for s in slugs if s in self.linked}

    def detail_columns_missing(self):
        return False


def _row(stage="normalized", content_hash="h1", **kw):
    norm = {"source": "gov24", "source_id": "1", "name": "청년 월세 지원", "url": "https://example.go.kr/1"}
    return {"stage": stage, "content_hash": content_hash, "normalized": norm, **kw}


def _install(monkeypatch, fake: FakeStaging):
    for name in (
        "staging_select",
        "staging_get",
        "staging_count",
        "programs_live",
        "staging_apply_refined",
        "program_get",
        "programs_update",
        "programs_without_guide",
        "programs_review_due",
        "programs_with_reviews",
        "programs_with_guide",
        "community_reviews_recent",
        "community_reviews_for",
        "programs_guides",
        "community_summary_rows",
        "community_summary_keys_elsewhere",
        "community_summary_insert",
        "community_summary_update",
        "community_summary_hide",
        "staging_normalized",
        "curated_get",
        "curated_update",
        "curated_insert",
        "programs_by_slugs",
        "detail_columns_missing",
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
    # 대기열을 비우는 기본값 — 큐레이션·보강 대상을 보는 시험은 각자 다시 바꾼다
    monkeypatch.setattr(pipeline, "curated_stale", lambda days=30, kind=None, limit=20: {"items": []})
    monkeypatch.setattr(pipeline, "guide_detail_next", lambda limit, category=None: {"items": []})
    # 회원 후기 대기열은 각 시험이 필요할 때만 채운다 — 기본은 없음
    monkeypatch.setattr(pipeline, "community_review_next", lambda limit: {"count": 0, "items": []})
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


def test_apply_collects_post_hub_and_curated_paths_for_indexnow(monkeypatch):
    """IndexNow 에 보낼 published_paths — 글 주소와 그 글의 지역·총정리 허브(중복 1번)를 함께 담는다."""
    fake = FakeStaging({("gov24", "1"): _row(content_hash="h1")})
    _install(monkeypatch, fake)

    def publish_keys(keys, dry_run=False):
        for src, sid in keys:
            fake.rows[(src, sid)]["stage"] = "published"
        return {
            "dry_run": dry_run,
            "counts": {"inserted": len(keys)},
            "preview": [],
            "paths": ["/post/%EA%B3%A1%EC%84%B1-%EC%B2%AD%EB%85%84"],
            "hub_paths": [
                "/region/%EC%A0%84%EB%82%A8",
                "/region/%EC%A0%84%EB%82%A8/%EA%B3%A1%EC%84%B1%EA%B5%B0",
                "/summary/%EC%A0%84%EB%82%A8-%EC%B2%AD%EB%85%84",
                "/region/%EC%A0%84%EB%82%A8",  # 같은 허브를 두 글이 바꿨을 때는 한 번만
            ],
        }

    monkeypatch.setattr(pipeline, "publish_keys", publish_keys)

    result = exchange.apply_payload({"items": [_refined()], "guides": []})

    assert result["published_paths"] == [
        "/post/%EA%B3%A1%EC%84%B1-%EC%B2%AD%EB%85%84",
        "/region/%EC%A0%84%EB%82%A8",
        "/region/%EC%A0%84%EB%82%A8/%EA%B3%A1%EC%84%B1%EA%B5%B0",
        "/summary/%EC%A0%84%EB%82%A8-%EC%B2%AD%EB%85%84",
    ]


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


# ── 기존 공고 보강 (detail_missing) ────────────────────────────────
def test_guide_items_include_detail_gaps(monkeypatch):
    fake = FakeStaging({})
    _install(monkeypatch, fake)
    monkeypatch.setattr(pipeline, "guide_next", lambda limit, category=None, refresh=False: {"items": []})
    current = {"quick": {"who": "청년", "amount": "월 20만 원", "when": "상시"}}
    monkeypatch.setattr(
        pipeline,
        "guide_detail_next",
        lambda limit, category=None: {
            "items": [
                {
                    "id": "p3",
                    "name": "보강할 글",
                    "guide": current,
                    "refined": {},
                    "original": {},
                    "missing_details": ["pitfalls", "year_changes"],
                }
            ]
        },
    )

    payload = exchange.build_pending(limit=1, guides=3, with_evidence=False, curated=0)

    item = payload["guides"][0]
    assert item["reason"] == "detail_missing" and item["reasons"] == ["detail_missing"]
    assert item["missing_details"] == ["pitfalls", "year_changes"]
    assert item["guide"] == current  # 이어 쓸 현재 해설
    assert item["guide_hash"] == exchange.fingerprint(current)
    assert payload["counts"]["curated"] == 0  # curated=0 이면 내보내지 않는다
    # 상세 위젯 칸의 모양·상한도 함께 준다 — 피클이 규격을 짐작하지 않게
    assert payload["detail_blocks"]["keys"] == ["pitfalls", "year_changes", "self_check_items", "checklist_docs"]
    assert payload["detail_blocks"]["max"]["self_check_items"] == 6


def test_guide_patch_writes_detail_columns(monkeypatch):
    current = {"quick": {"who": "만 19~34세", "amount": "월 20만 원", "when": "상시"}}
    fake = FakeStaging({})
    fake.programs["p1"] = {"guide": current}
    _install(monkeypatch, fake)
    patch = {
        "pitfalls": [{"title": "소득 기준을 총소득으로 오해", "detail": "소득인정액 기준입니다"}],
        "year_changes": [{"item": "최저임금", "before": "10,030원", "after": "10,320원"}],
        "self_check_items": ["만 19~34세인가요?", "무주택인가요?"],
        "checklist_docs": ["주민등록등본 1통"],
        "reviews_checked": "2026-11-19",
    }

    result = exchange.apply_payload(
        {"guides": [{"program_id": "p1", "guide_hash": exchange.fingerprint(current), "guide_patch": patch}]}
    )

    assert result["counts"]["guides_applied"] == 1
    assert result["counts"]["guides_errors"] == 0
    saved = fake.programs["p1"]
    assert saved["guide"]["pitfalls"] == patch["pitfalls"]
    # 같은 값이 programs 의 상세 위젯 컬럼에도 들어간다 (migration 022)
    assert saved["pitfalls"] == patch["pitfalls"]
    assert saved["year_changes"] == patch["year_changes"]
    assert saved["self_check_items"] == [{"question": q} for q in patch["self_check_items"]]
    assert saved["checklist_docs"] == patch["checklist_docs"]
    assert saved["guide"]["quick"] == current["quick"]  # 받지 않은 칸은 그대로


# ── 큐레이션 페이지 (상황별 가이드 · 제도 비교 · 계산기 법정 수치) ──────────
def _page(**kw):
    page = {
        "kind": "guide",
        "slug": "newlywed-pregnancy",
        "title": "신혼부부·임신 준비 가이드",
        "short": "결혼과 출산을 앞두고 챙길 것",
        "description": "",
        "keywords": ["신혼", "출산"],
        "payload": {"intro": "…", "steps": [{"phase": "신청", "items": []}]},
        "linked_program_slugs": ["청년-월세-지원-abc12345"],
        "category_tags": ["출산"],
        "source_urls": ["https://www.bokjiro.go.kr/"],
        "status": "published",
        "verified_at": "2026-09-01",
    }
    page.update(kw)
    return page


def test_pending_exports_curated_pages_with_payload_and_page_hash(monkeypatch):
    fake = FakeStaging({})
    _install(monkeypatch, fake)
    page = _page()
    fake.curated[("guide", "newlywed-pregnancy")] = page
    fake.linked["청년-월세-지원-abc12345"] = {"name": "청년 월세 지원", "status": "published", "application_end": None}
    monkeypatch.setattr(
        pipeline,
        "curated_stale",
        lambda days=30, kind=None, limit=20: {
            "items": [
                {
                    "kind": "guide",
                    "slug": "newlywed-pregnancy",
                    "title": page["title"],
                    "reasons": ["verified_old"],
                    "days_since": 79,
                }
            ]
        },
    )

    payload = exchange.build_pending(limit=1, guides=0, curated=2, with_evidence=False)

    assert payload["counts"]["curated"] == 1
    item = payload["curated"][0]
    assert item["kind"] == "guide" and item["slug"] == "newlywed-pregnancy"
    assert item["reason"] == "verified_old" and item["reasons"] == ["verified_old"]
    # 피클은 DB 에 붙지 않는다 — 지금 본문(payload 포함)을 그대로 받아야 고칠 수 있다
    assert item["page"]["payload"] == page["payload"]
    assert item["page"]["linked_program_slugs"] == page["linked_program_slugs"]
    assert item["page_hash"] == exchange.page_fingerprint(page)
    assert item["linked_programs"] == [
        {"slug": "청년-월세-지원-abc12345", "found": True, "name": "청년 월세 지원", "status": "published", "application_end": None}
    ]
    assert "curated" in payload["how_to"] and "payload_patch" in payload["how_to"]


def test_curated_apply_patches_only_after_hash_matches(monkeypatch):
    page = _page()
    fake = FakeStaging({})
    _install(monkeypatch, fake)
    fake.curated[("guide", "newlywed-pregnancy")] = page

    ok = exchange.apply_payload(
        {
            "curated": [
                {
                    "kind": "guide",
                    "slug": "newlywed-pregnancy",
                    "page_hash": exchange.page_fingerprint(page),
                    "title": "신혼부부·임신 준비 가이드(2026)",
                    "payload_patch": {"intro": "새 소개"},
                }
            ]
        }
    )

    assert ok["counts"]["curated_applied"] == 1 and ok["counts"]["curated_errors"] == 0
    saved = fake.curated[("guide", "newlywed-pregnancy")]
    assert saved["title"].endswith("(2026)")
    assert saved["payload"]["intro"] == "새 소개"
    assert saved["payload"]["steps"] == page["payload"]["steps"]  # 받은 칸만 바뀐다
    assert saved["verified_at"] == exchange.n.today().isoformat()  # 확인일을 안 보내면 오늘로

    # 그사이 클로드 데스크톱이 고쳤으면(지문이 다르면) 덮어쓰지 않는다
    stale = exchange.apply_payload(
        {"curated": [{"kind": "guide", "slug": "newlywed-pregnancy", "page_hash": "옛 본문", "title": "덮어쓰기"}]}
    )

    assert stale["counts"]["curated_skipped"] == 1
    assert "page_changed" in stale["curated"]["skipped"][0]["why"]
    assert fake.curated[("guide", "newlywed-pregnancy")]["title"].endswith("(2026)")


def test_curated_apply_is_idempotent_and_dry_run_writes_nothing(monkeypatch):
    page = _page()
    fake = FakeStaging({})
    _install(monkeypatch, fake)
    fake.curated[("guide", "newlywed-pregnancy")] = page
    item = {
        "kind": "guide",
        "slug": "newlywed-pregnancy",
        "page_hash": exchange.page_fingerprint(page),
        "payload_patch": {"intro": "새 소개"},
    }

    dry = exchange.apply_payload({"curated": [item]}, dry_run=True)
    assert dry["counts"]["curated_applied"] == 1 and fake.curated_writes == []

    first = exchange.apply_payload({"curated": [item]})
    second = exchange.apply_payload({"curated": [item]})  # 같은 파일을 다시 넣어도

    assert first["counts"]["curated_applied"] == 1
    assert second["counts"]["curated_skipped"] == 1  # 본문이 이미 바뀌었으니 지문이 다르다 → 조용히 건너뛴다
    assert len(fake.curated_writes) == 1


def test_curated_calc_rule_merges_only_sent_numbers(monkeypatch):
    page = _page(
        kind="calc_rule",
        slug="unemployment",
        title="실업급여 계산기",
        payload={"year": 2026, "dailyUpper": 68100, "benefitDays": [[1, 120, 120]]},
        linked_program_slugs=[],
        category_tags=[],
        keywords=[],
    )
    fake = FakeStaging({})
    _install(monkeypatch, fake)
    fake.curated[("calc_rule", "unemployment")] = page

    result = exchange.apply_payload(
        {
            "curated": [
                {
                    "kind": "calc_rule",
                    "slug": "unemployment",
                    "page_hash": exchange.page_fingerprint(page),
                    "payload": {"dailyUpper": 70000},
                    "verified_at": "2026-11-19",
                }
            ]
        }
    )

    assert result["counts"]["curated_applied"] == 1
    saved = fake.curated[("calc_rule", "unemployment")]
    assert saved["payload"]["dailyUpper"] == 70000
    assert saved["payload"]["year"] == 2026  # 바뀐 칸만 보내도 나머지 수치는 남는다
    assert saved["payload"]["benefitDays"] == [[1, 120, 120]]
    assert saved["verified_at"] == "2026-11-19"


def test_curated_apply_rejects_unknown_page_and_bad_input(monkeypatch):
    page = _page()
    fake = FakeStaging({})
    _install(monkeypatch, fake)
    fake.curated[("guide", "newlywed-pregnancy")] = page

    result = exchange.apply_payload(
        {
            "curated": [
                {  # 대기열에 없던 페이지는 만들지 않는다
                    "kind": "guide",
                    "slug": "없는-페이지",
                    "page_hash": None,
                    "title": "새 페이지",
                    "payload": {},
                },
                {  # 지문 없이는 어느 본문을 고친 것인지 알 수 없다
                    "kind": "guide",
                    "slug": "newlywed-pregnancy",
                    "title": "지문 없음",
                },
                {  # payload 가 객체가 아니다
                    "kind": "guide",
                    "slug": "newlywed-pregnancy",
                    "page_hash": exchange.page_fingerprint(page),
                    "payload": [1, 2],
                },
                {  # 바꿀 칸이 없다
                    "kind": "guide",
                    "slug": "newlywed-pregnancy",
                    "page_hash": exchange.page_fingerprint(page),
                },
                {  # kind 가 목록에 없다
                    "kind": "event",
                    "slug": "something",
                    "page_hash": "x",
                    "title": "이벤트",
                },
            ]
        }
    )

    assert result["counts"]["curated_applied"] == 0
    assert result["counts"]["curated_errors"] == 5
    assert fake.curated_writes == []
    assert fake.curated[("guide", "newlywed-pregnancy")]["title"] == page["title"]


def test_summaries_report_curated_and_detail_columns():
    ready = exchange.ready_summary_markdown(
        {
            "counts": {"curated_applied": 2, "curated_skipped": 1, "curated_errors": 0},
            "curated": {"skipped": [{"kind": "guide", "slug": "a", "why": "page_changed"}], "errors": []},
            "detail_columns_skipped": True,
        }
    )
    pending = exchange.pending_summary_markdown(
        {"counts": {"curated": 1}, "curated": [{"kind": "calc_rule", "slug": "unemployment", "title": "실업급여", "reasons": ["verified_old"]}]}
    )

    assert "가이드·비교·계산기 수치: 반영 2" in ready
    assert "page_changed" in ready
    assert "022_detail_blocks.sql" in ready
    assert "가이드·비교·계산기 수치 점검: 1건" in pending
    assert "calc_rule/unemployment" in pending


def test_pending_survives_missing_curated_table(monkeypatch):
    """020 마이그레이션 전 DB(curated_pages 없음)여도 수집·가공 대기열은 나가야 한다."""
    fake = FakeStaging({("gov24", "1"): _row(content_hash="h1")})
    _install(monkeypatch, fake)
    monkeypatch.setattr(exchange.reviews, "reviews_search", lambda *a, **k: {"candidates": []})
    monkeypatch.setattr(exchange.reviews, "blog_total", lambda *a, **k: None)

    def boom(days=30, kind=None, limit=20):
        raise exchange.store.StoreError("Supabase 404: relation curated_pages does not exist")

    monkeypatch.setattr(pipeline, "curated_stale", boom)
    payload = exchange.build_pending(limit=2, guides=0, curated=2, with_evidence=False)

    assert payload["counts"]["exported"] == 1 and payload["curated"] == []
    assert "curated_pages" in payload["curated_error"]
    assert payload["items"][0]["content_hash"] == "h1"


def test_pending_carries_community_review_queue(monkeypatch):
    """회원 후기가 쌓인 글은 guides[] 로 나가고 payload.counts 에 건수가 찍힌다 (선순환)."""
    fake = FakeStaging({})
    _install(monkeypatch, fake)
    monkeypatch.setattr(exchange.reviews, "reviews_search", lambda *a, **k: {"candidates": []})
    monkeypatch.setattr(exchange.reviews, "blog_total", lambda *a, **k: None)
    monkeypatch.setattr(pipeline, "guide_next", lambda limit, category=None, refresh=False: {"items": []})

    def community_next(limit):
        return {
            "count": 1,
            "items": [
                {
                    "id": "program-1",
                    "name": "청년 월세 지원",
                    "guide": {"quick": {"who": "만 19~34세 청년"}},
                    "site_reviews": [{"body": "3주 만에 입금됐어요", "outcome": "승인"}],
                    "community_reviews": {"total": 1, "newest": "2026-11-20", "last_synced": None},
                }
            ],
        }

    monkeypatch.setattr(pipeline, "community_review_next", community_next)
    payload = exchange.build_pending(limit=1, guides=3, with_evidence=False, curated=0)

    assert payload["counts"]["community_reviews"] == 1
    entry = payload["guides"][0]
    assert entry["reason"] == "community_reviews"
    assert entry["site_reviews"][0]["outcome"] == "승인"
    assert entry["community_reviews"]["newest"] == "2026-11-20"
    assert "site_tips" in payload["how_to"] and "community_reviews_checked" in payload["how_to"]


def test_pending_survives_missing_community_table(monkeypatch):
    """025 마이그레이션 전 DB(community_posts 없음)여도 수집·가공 대기열은 나간다."""
    fake = FakeStaging({})
    _install(monkeypatch, fake)
    monkeypatch.setattr(exchange.reviews, "reviews_search", lambda *a, **k: {"candidates": []})
    monkeypatch.setattr(exchange.reviews, "blog_total", lambda *a, **k: None)
    monkeypatch.setattr(pipeline, "guide_next", lambda limit, category=None, refresh=False: {"items": []})
    monkeypatch.setattr(
        pipeline,
        "community_review_next",
        lambda limit: {"count": 0, "items": [], "error": "community_posts 를 읽지 못했습니다 — 404 (025 확인)"},
    )
    monkeypatch.setattr(pipeline, "community_reviews_by_program", lambda ids, per_program=5: {})

    payload = exchange.build_pending(limit=1, guides=1, with_evidence=False, curated=0)

    assert payload["counts"]["guides"] == 0
    assert "community_posts" in payload["community_reviews_error"]
