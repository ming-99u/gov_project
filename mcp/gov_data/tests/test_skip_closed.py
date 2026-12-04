"""이미 마감된 신규 공고는 수집 대기열에 넣지 않는다 (2026-12-04).

사용자 지시("수집할때 마감된건 이제 걸러도 될듯")에 따른 수집 단계 필터.

  * 신규 + 마감(종료일 < KST 오늘)  → staging 에 쓰지 않는다(skip_closed)
  * 마감일 당일·상시모집·기간 미상  → 그대로 대기열로
  * 이미 공개된 글이 마감된 경우      → 대기열에 다시 쓰지는 않되 종료일을 채워 마감 정리가 내리게 한다
"""

from __future__ import annotations

from datetime import date

from gov_data.core import pipeline
from gov_data.core.adapter import ListPage, NormalizedProgram, SourceAdapter

TODAY = date(2026, 12, 4)


class _Adapter(SourceAdapter):
    """목록 단계에서 모집상태·종료일이 확정되는 출처(kstartup·youth 모양) — 상세 호출 없음."""

    name = "kstartup"
    label = "K-Startup 사업공고"
    env_keys: tuple[str, ...] = ()
    implemented = True
    sorted_desc = True
    has_detail = False

    def __init__(self, items: list[dict]):
        self._items = items

    def fetch_list(self, page: int, recruit: str) -> ListPage:
        return ListPage(self._items if page == 1 else [], has_more=False, total=len(self._items))

    def item_id(self, item: dict) -> str:
        return str(item["id"])

    def item_date(self, item: dict) -> date | None:
        return None

    def content_key(self, item: dict) -> dict:
        return item

    def to_normalized(self, item: dict) -> NormalizedProgram:
        return NormalizedProgram(
            source=self.name,
            source_id=str(item["id"]),
            name=f"2026년 지원사업 공고 {item['id']}",
            url=f"https://example.kr/{item['id']}",
            application_start=item.get("start"),
            application_end=item.get("end"),
            recruit_status=item["status"],
        )


def _item(sid: str, *, end: date | None, status: str = "open", start: date | None = date(2026, 11, 20)) -> dict:
    return {"id": sid, "start": start, "end": end, "status": status}


def _run(monkeypatch, items, *, existing=None, recruit="open"):
    upserted: list[dict] = []
    patched: list[tuple[str, dict]] = []
    closed_rows: list[tuple[str, dict]] = []

    monkeypatch.setattr(pipeline, "adapters", lambda source="all": [_Adapter(items)])
    monkeypatch.setattr(pipeline.n, "today", lambda: TODAY)
    monkeypatch.setattr(pipeline.store, "sync_get", lambda: {})
    monkeypatch.setattr(pipeline.store, "sync_set", lambda *a, **kw: None)
    monkeypatch.setattr(pipeline.store, "staging_select", lambda stage, source=None, **kw: [])
    monkeypatch.setattr(pipeline.store, "staging_existing", lambda src, ids: dict(existing or {}))
    monkeypatch.setattr(pipeline.store, "staging_upsert", lambda rows: upserted.extend(rows))
    monkeypatch.setattr(pipeline.store, "staging_patch", lambda src, sid, fields: patched.append((sid, fields)))
    monkeypatch.setattr(pipeline.store, "programs_existing", lambda src, ids: {sid: {"id": sid} for sid in ids})
    monkeypatch.setattr(pipeline.store, "programs_update", lambda pid, fields: closed_rows.append((pid, fields)))

    report = pipeline.collect(source="kstartup", recruit=recruit, dry_run=False)
    return report["sources"][0], upserted, patched, closed_rows


def _existing(sid: str, *, stage: str = "normalized", **norm) -> dict:
    normalized = {
        "source": "kstartup",
        "source_id": sid,
        "name": f"2026년 지원사업 공고 {sid}",
        "url": f"https://example.kr/{sid}",
        "application_end": "2026-12-20",
        "recruit_status": "open",
        **norm,
    }
    return {"source": "kstartup", "source_id": sid, "content_hash": "old-hash", "stage": stage, "normalized": normalized}


def test_closed_new_notice_is_not_queued(monkeypatch):
    items = [
        _item("closed", end=date(2026, 12, 1), status="closed"),
        _item("today", end=date(2026, 12, 4), status="open"),  # 마감일 당일은 접수 중
        _item("open", end=date(2026, 12, 20), status="open"),
        _item("always", end=None, status="always"),
        _item("unknown", end=None, status="unknown"),
    ]
    entry, upserted, _patched, _closed = _run(monkeypatch, items)

    assert entry["ok"] is True
    assert entry["counts"]["skip_closed"] == 1
    assert [row["source_id"] for row in upserted] == ["today", "open", "always", "unknown"]
    assert all(row["stage"] == "normalized" for row in upserted)


def test_closed_notice_wins_over_count_but_not_written(monkeypatch):
    """종료일로 판정 — recruit_status 가 open 으로 잘못 와도 종료일이 지났으면 넣지 않는다."""
    items = [_item("stale", end=date(2026, 12, 3), status="open")]
    entry, upserted, _patched, _closed = _run(monkeypatch, items)

    assert entry["counts"]["skip_closed"] == 1
    assert upserted == []


def test_published_notice_that_closed_is_still_brought_down(monkeypatch):
    """이미 공개된 글은 마감 상태 갱신이 계속 동작해야 한다 — 대기열에 다시 쓰지 않고 종료일만 채운다."""
    items = [_item("live", end=date(2026, 12, 1), status="closed")]
    entry, upserted, _patched, closed = _run(monkeypatch, items, existing={"live": _existing("live", stage="published")})

    assert entry["counts"]["skip_closed"] == 1
    assert entry["counts"]["closed_published"] == 1
    assert upserted == []
    assert [pid for pid, _ in closed] == ["live"]


def test_all_mode_still_keeps_closed(monkeypatch):
    """recruit=all(과거 수집·점검)이면 예전처럼 마감된 건도 대기열에 남는다."""
    items = [_item("closed", end=date(2026, 12, 1), status="closed")]
    entry, upserted, _patched, _closed = _run(monkeypatch, items, recruit="all")

    assert entry["counts"].get("skip_closed", 0) == 0
    assert [row["source_id"] for row in upserted] == ["closed"]
