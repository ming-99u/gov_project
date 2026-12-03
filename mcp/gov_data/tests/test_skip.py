"""영구 스킵 — 2차 가공에서 뺀 건이 다음 대기열에 다시 나오지 않게.

2026-11-24 실제 문제: 한 배치에서 80건 중 31건을 수요 미달·원문 부실·신규신청 불가로 뺐는데,
그 건들은 `stage='normalized'` 그대로라 다음 배치에 다시 섞여 실효 신규 처리량이 62%로 떨어졌다.
스킵은 `stage='skipped'` 로 내린다 — `filtered`(모집 상태로 걸러진 건, `_reopen_upcoming` 이 다시 올림)와 구분.
"""

from __future__ import annotations

from gov_data.core import exchange, pipeline, store

TODAY = "2026-11-24"


def _row(stage="normalized", h="h1", sid="1", **kw) -> dict:
    return {
        "stage": stage,
        "content_hash": h,
        "normalized": {"source": "gov24", "source_id": sid, "name": f"사업 {sid}"},
        **kw,
    }


class FakeStore:
    """program_staging 최소 구현 — 스킵이 쓰는 함수만."""

    def __init__(self, rows: dict[tuple[str, str], dict]):
        self.rows = rows
        self.skipped: list[tuple[str, str, str, str | None]] = []
        self.restored: list[tuple[str, str]] = []

    def staging_get(self, source, source_id):
        row = self.rows.get((source, source_id))
        return {"source": source, "source_id": source_id, **row} if row else None

    def staging_skip(self, source, source_id, expected_hash, reason=None):
        row = self.rows.get((source, source_id))
        if not row or row.get("stage") != "normalized" or row.get("content_hash") != expected_hash:
            return 0
        row["stage"] = "skipped"
        self.skipped.append((source, source_id, expected_hash, reason))
        return 1

    def staging_unskip(self, source, source_id):
        row = self.rows.get((source, source_id))
        if not row or row.get("stage") != "skipped":
            return 0
        row["stage"] = "normalized"
        self.restored.append((source, source_id))
        return 1

    def staging_select(self, stage, source=None, limit=10, select="*", recruit=None, extra=None, order=None, **kw):
        out = []
        for (src, sid), row in self.rows.items():
            if row.get("stage") != stage or (source and src != source):
                continue
            if (extra or {}).get("prev_normalized") == "not.is.null" and not row.get("prev_normalized"):
                continue
            if (extra or {}).get("prev_normalized") == "is.null" and row.get("prev_normalized"):
                continue
            out.append({"source": src, "source_id": sid, "item_date": None, **row})
        return out[:limit]

    def programs_live(self, source, ids):
        return {}

    def staging_count(self, stage, source=None):
        return sum(1 for row in self.rows.values() if row.get("stage") == stage)


# ── MCP 쪽 (데스크톱) ─────────────────────────────────────────
def test_skip_marks_stage_and_records_reason(monkeypatch):
    fake = FakeStore({("gov24", "1"): _row()})
    monkeypatch.setattr(pipeline.store, "staging_get", fake.staging_get)
    monkeypatch.setattr(pipeline.store, "staging_skip", fake.staging_skip)
    monkeypatch.setattr(pipeline.store, "skip_columns_missing", lambda: False)

    out = pipeline.staging_skip_items(
        [{"source": "gov24", "source_id": "1", "name": "사업 1"}], reason="블로그 500건 미만 · 원문 양식"
    )

    assert out["skipped"] == 1 and not out["errors"]
    assert fake.rows[("gov24", "1")]["stage"] == "skipped"
    # content_hash 를 주지 않으면 지금 DB 값을 쓴다
    assert fake.skipped == [("gov24", "1", "h1", "블로그 500건 미만 · 원문 양식")]


def test_skip_preview_writes_nothing(monkeypatch):
    fake = FakeStore({("gov24", "1"): _row()})
    monkeypatch.setattr(pipeline.store, "staging_get", fake.staging_get)
    monkeypatch.setattr(pipeline.store, "staging_skip", fake.staging_skip)
    monkeypatch.setattr(pipeline.store, "skip_columns_missing", lambda: False)

    out = pipeline.staging_skip_items([{"source": "gov24", "source_id": "1"}], reason="미달", dry_run=True)

    assert out["dry_run"] is True and out["skipped"] == 1
    assert fake.rows[("gov24", "1")]["stage"] == "normalized"
    assert fake.skipped == []


def test_skip_refuses_published_article(monkeypatch):
    """이미 가공·발행한 글은 스킵 대상이 아니다 — 공개 글은 status·cleanup_expired 로 다룬다."""
    fake = FakeStore({("gov24", "1"): _row(stage="published")})
    monkeypatch.setattr(pipeline.store, "staging_get", fake.staging_get)
    monkeypatch.setattr(pipeline.store, "staging_skip", fake.staging_skip)
    monkeypatch.setattr(pipeline.store, "skip_columns_missing", lambda: False)

    out = pipeline.staging_skip_items([{"source": "gov24", "source_id": "1"}], reason="미달")

    assert out["skipped"] == 0
    assert "published" in out["errors"][0]["error"]
    assert fake.rows[("gov24", "1")]["stage"] == "published"


def test_skip_twice_is_idempotent(monkeypatch):
    fake = FakeStore({("gov24", "1"): _row()})
    monkeypatch.setattr(pipeline.store, "staging_get", fake.staging_get)
    monkeypatch.setattr(pipeline.store, "staging_skip", fake.staging_skip)
    monkeypatch.setattr(pipeline.store, "skip_columns_missing", lambda: False)

    pipeline.staging_skip_items([{"source": "gov24", "source_id": "1"}], reason="미달")
    again = pipeline.staging_skip_items([{"source": "gov24", "source_id": "1"}], reason="미달")

    assert again["skipped"] == 0
    assert again["already"][0]["why"] == "이미 스킵된 건"


def test_skip_refuses_when_hash_moved_on(monkeypatch):
    """원문이 바뀌었으면 스킵하지 않는다 — 바뀐 원문은 다시 판단해야 한다."""
    fake = FakeStore({("gov24", "1"): _row(h="h2")})
    monkeypatch.setattr(pipeline.store, "staging_get", fake.staging_get)
    monkeypatch.setattr(pipeline.store, "staging_skip", fake.staging_skip)
    monkeypatch.setattr(pipeline.store, "skip_columns_missing", lambda: False)

    out = pipeline.staging_skip_items([{"source": "gov24", "source_id": "1", "content_hash": "h1"}], reason="미달")

    assert out["skipped"] == 0
    assert "바뀌었" in out["already"][0]["why"]


def test_unskip_restores_to_queue(monkeypatch):
    fake = FakeStore({("gov24", "1"): _row(stage="skipped")})
    monkeypatch.setattr(pipeline.store, "staging_get", fake.staging_get)
    monkeypatch.setattr(pipeline.store, "staging_select", fake.staging_select)
    monkeypatch.setattr(pipeline.store, "staging_unskip", fake.staging_unskip)

    preview = pipeline.staging_unskip("gov24")
    assert preview["restored"] == 1 and preview["dry_run"] is True
    assert fake.rows[("gov24", "1")]["stage"] == "skipped"

    done = pipeline.staging_unskip("gov24", dry_run=False)
    assert done["restored"] == 1
    assert fake.rows[("gov24", "1")]["stage"] == "normalized"


# ── Actions 쪽 (refined_ready.json) ───────────────────────────
def _apply(monkeypatch, fake: FakeStore, payload: dict, dry_run=False):
    monkeypatch.setattr(exchange.store, "staging_get", fake.staging_get)
    monkeypatch.setattr(exchange.store, "staging_skip", fake.staging_skip)
    monkeypatch.setattr(exchange.store, "skip_columns_missing", lambda: False)
    monkeypatch.setattr(pipeline, "_rules_version", lambda: "rules-v1")
    return exchange.apply_payload(payload, dry_run=dry_run)


def test_apply_payload_applies_skipped_list(monkeypatch):
    fake = FakeStore({("gov24", "1"): _row()})
    payload = {
        "schema": exchange.READY_SCHEMA,
        "items": [],
        "guides": [],
        "curated": [],
        "skipped": [{"source": "gov24", "source_id": "1", "content_hash": "h1", "reason": "신규신청 불가"}],
    }

    result = _apply(monkeypatch, fake, payload)

    assert result["counts"]["skips_applied"] == 1
    assert result["skips"]["applied"][0]["reason"] == "신규신청 불가"
    assert fake.rows[("gov24", "1")]["stage"] == "skipped"
    assert fake.skipped[0][3] == "신규신청 불가"


def test_apply_payload_skip_needs_hash(monkeypatch):
    fake = FakeStore({("gov24", "1"): _row()})
    payload = {"schema": exchange.READY_SCHEMA, "skipped": [{"source": "gov24", "source_id": "1"}]}

    result = _apply(monkeypatch, fake, payload)

    assert result["counts"]["skips_errors"] == 1
    assert "content_hash" in result["skips"]["errors"][0]["error"]
    assert fake.rows[("gov24", "1")]["stage"] == "normalized"


def test_apply_payload_skip_already_handled(monkeypatch):
    """다른 곳(클로드 데스크톱)이 먼저 스킵했으면 조용히 건너뛰고 이유만 남긴다."""
    fake = FakeStore({("gov24", "1"): _row(stage="skipped")})
    payload = {
        "schema": exchange.READY_SCHEMA,
        "skipped": [{"source": "gov24", "source_id": "1", "content_hash": "h1"}],
    }

    result = _apply(monkeypatch, fake, payload)

    assert result["counts"]["skips_applied"] == 0
    assert result["counts"]["skips_skipped"] == 1
    assert "already_handled" in result["skips"]["skipped"][0]["why"]


def test_skipped_item_does_not_come_back_to_export(monkeypatch):
    """스킵한 건은 다음 export-pending 에 나오지 않는다 — 이 기능의 목적."""
    fake = FakeStore({("gov24", "1"): _row(), ("gov24", "2"): _row(h="h2", sid="2")})
    monkeypatch.setattr(exchange.store, "staging_select", fake.staging_select)
    monkeypatch.setattr(exchange.store, "staging_get", fake.staging_get)
    monkeypatch.setattr(exchange.store, "staging_skip", fake.staging_skip)
    monkeypatch.setattr(exchange.store, "staging_count", fake.staging_count)
    monkeypatch.setattr(exchange.store, "programs_live", fake.programs_live)
    monkeypatch.setattr(exchange.store, "skip_columns_missing", lambda: False)
    monkeypatch.setattr(pipeline, "_rules_version", lambda: "rules-v1")

    exchange.apply_payload(
        {"schema": exchange.READY_SCHEMA, "skipped": [{"source": "gov24", "source_id": "1", "content_hash": "h1"}]}
    )
    items, _, _, _ = exchange._refine_items(10, today=__import__("datetime").date(2026, 11, 24))

    assert [it["source_id"] for it in items] == ["2"]


def test_summary_reports_skips():
    result = {
        "counts": {"applied": 0, "skips_applied": 2, "skips_skipped": 0, "skips_errors": 0},
        "skips": {"applied": [{"source": "gov24", "source_id": "1", "name": "사업 1", "reason": "원문 부실"}]},
        "skip_columns_skipped": True,
    }
    md = exchange.ready_summary_markdown(result)
    assert "영구 스킵: 반영 2" in md
    assert "025_staging_skip.sql" in md
    assert "원문 부실" in md


# ── DB 방어: 025 이전이어도 스킵은 된다 ────────────────────────
class _Resp:
    status_code = 200
    text = ""

    def __init__(self, rows):
        self._rows = rows

    def json(self):
        return self._rows


class _FakeClient:
    def __init__(self):
        self.payloads: list[dict] = []

    def patch(self, path, params=None, headers=None, json=None):
        self.payloads.append(json)
        if "skipped_at" in json:
            raise store.StoreError(
                "Supabase 400: {'code': 'PGRST204', 'message': \"Could not find the 'skipped_at' column\"}"
            )
        return _Resp([{"source_id": "1"}])


def test_store_skip_works_before_migration_025(monkeypatch):
    client = _FakeClient()
    monkeypatch.setattr(store, "_c", lambda: client)
    monkeypatch.setattr(store, "_skip_columns_missing", False)

    assert store.staging_skip("gov24", "1", "h1", reason="미달") == 1
    assert client.payloads[0]["stage"] == "skipped" and "skipped_at" in client.payloads[0]
    # 컬럼이 없다고 거절되면 stage 만 쓰고 넘어간다 + 사람에게 알린다
    assert client.payloads[1] == {"stage": "skipped"}
    assert store.skip_columns_missing() is True
