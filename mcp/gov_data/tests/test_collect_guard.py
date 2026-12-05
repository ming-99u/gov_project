"""하루 한 번만 수집한다 — sync_state.last_success 가 오늘(KST)이면 그 출처는 건너뛴다 (2026-12-06).

지키려는 것
  1) 06:14 수동 실행 뒤 07:30 예약 크론이 또 돌아도 복지로 중앙부처 하루 한도(100회)를 두 번 쓰지 않는다
  2) last_success 는 UTC 로 적히므로 **KST 날짜**로 비교한다 (07:30 KST = 22:30 UTC 전날)
  3) 실패만 하고 끝난 출처(last_success 없음)는 막지 않는다 — 다시 받아야 한다
  4) 정말 한 번 더 받아야 할 때는 force=True 로 지나간다
"""

from __future__ import annotations

from datetime import date

from gov_data.core import pipeline
from gov_data.core.adapter import ListPage, NormalizedProgram, SourceAdapter

TODAY = date(2026, 12, 6)


class _Adapter(SourceAdapter):
    """목록 단계에서 끝나는 출처(kstartup 모양) — 상세 호출 없음."""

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
            application_end=date(2026, 12, 31),
            recruit_status="open",
        )


def test_already_collected_today_reads_last_success_in_kst():
    # 22:30 UTC 전날 = 07:30 KST 오늘 — 오늘 수집한 것으로 본다
    assert pipeline.already_collected_today(
        {"kstartup": {"last_success": "2026-12-05T22:20:05+00:00"}}, "kstartup", TODAY
    )
    # 하루 전(KST 12-05 23:59)은 오늘이 아니다
    assert not pipeline.already_collected_today(
        {"kstartup": {"last_success": "2026-12-05T14:59:00+00:00"}}, "kstartup", TODAY
    )
    # 날짜만 적힌 예전 값도 읽는다
    assert pipeline.already_collected_today({"kstartup": {"last_success": "2026-12-06"}}, "kstartup", TODAY)
    # 기록이 없거나 실패만 한 출처는 막지 않는다
    assert not pipeline.already_collected_today({}, "kstartup", TODAY)
    assert not pipeline.already_collected_today({"kstartup": {"last_error": "HTTP 500"}}, "kstartup", TODAY)
    assert not pipeline.already_collected_today(
        {"gov24": {"last_success": "2026-12-06T00:10:00+00:00"}}, "kstartup", TODAY
    )


def _install(monkeypatch, *, sync: dict, upserts: list[dict]):
    monkeypatch.setattr(pipeline, "adapters", lambda source="all": [_Adapter([{"id": "1"}, {"id": "2"}])])
    monkeypatch.setattr(pipeline.n, "today", lambda: TODAY)
    monkeypatch.setattr(pipeline.store, "sync_get", lambda: sync)
    monkeypatch.setattr(pipeline.store, "sync_set", lambda *a, **kw: None)
    monkeypatch.setattr(pipeline.store, "staging_select", lambda stage, source=None, **kw: [])
    monkeypatch.setattr(pipeline.store, "staging_existing", lambda src, ids: {})
    monkeypatch.setattr(pipeline.store, "staging_upsert", lambda rows: upserts.extend(rows))
    monkeypatch.setattr(pipeline.store, "staging_patch", lambda src, sid, fields: None)
    monkeypatch.setattr(pipeline.http, "usage_restore", lambda *a, **kw: None)
    monkeypatch.setattr(pipeline.http, "usage_snapshot", lambda *a, **kw: {})


def test_collect_skips_source_collected_today(monkeypatch):
    upserts: list[dict] = []
    _install(monkeypatch, sync={"kstartup": {"last_success": "2026-12-05T22:20:05+00:00"}}, upserts=upserts)
    report = pipeline.collect(source="kstartup", recruit="open", dry_run=False)
    assert upserts == []  # 한 건도 쓰지 않았다 — 호출 한도를 쓰지 않은 채 끝난다
    entry = report["sources"][0]
    assert entry["skipped"] == "already_collected_today"
    assert entry["ok"] is True
    assert entry["api_calls"] == 0
    assert report["skipped_sources"][0]["source"] == "kstartup"


def test_collect_force_collects_again(monkeypatch):
    upserts: list[dict] = []
    _install(monkeypatch, sync={"kstartup": {"last_success": "2026-12-05T22:20:05+00:00"}}, upserts=upserts)
    report = pipeline.collect(source="kstartup", recruit="open", dry_run=False, force=True)
    assert len(upserts) == 2
    assert "skipped" not in report["sources"][0]
    assert "skipped_sources" not in report


def test_collect_runs_when_yesterday_only(monkeypatch):
    upserts: list[dict] = []
    _install(monkeypatch, sync={"kstartup": {"last_success": "2026-12-05T03:00:00+00:00"}}, upserts=upserts)
    report = pipeline.collect(source="kstartup", recruit="open", dry_run=False)
    assert len(upserts) == 2
    assert "skipped_sources" not in report
