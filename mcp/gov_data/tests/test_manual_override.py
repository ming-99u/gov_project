"""원문이 계속 '상시'를 줘도 사람이 확인한 보정을 유지한다 (2026-12-24 인천 아이 꿈 수당).

지키려는 것
  1) gov24 원문이 상시(recruit_status="always"·종료일 없음)여도 MANUAL_OVERRIDES 값이 1차 가공 결과에 적용된다
  2) 저장된 normalized 가 보정값과 같으면 collect 는 아무것도 쓰지 않는다(unchanged) — 매일 '원문 변경' 반복 방지
  3) 원문이 실제 종료일을 주기 시작하면 보정을 더 이상 덮지 않는다(원문이 이긴다)
  4) 보정 목록의 키는 NormalizedProgram 의 실제 필드여야 한다(오타 방지)
"""

from __future__ import annotations

from datetime import date

from gov_data.core import overrides, pipeline
from gov_data.core.adapter import ListPage, NormalizedProgram, SourceAdapter

TODAY = date(2026, 12, 24)
SOURCE, SID = "gov24", "628000000739"


class _IncheonAdapter(SourceAdapter):
    """정부24 모양 — 원문이 '상시'면 종료일 없음·always 로 1차 가공한다."""

    name = SOURCE
    label = "정부24"
    env_keys: tuple[str, ...] = ()
    implemented = True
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
        end = item.get("end")
        return NormalizedProgram(
            source=self.name,
            source_id=str(item["id"]),
            name="인천 아이 꿈 수당 월 5만원 인천e음",
            url="https://plus.gov.kr/example",
            application_end=end,
            deadline_text=item.get("deadline", "상시" if end is None else "2027.1.31.까지"),
            recruit_status="always" if end is None else "open",
        )


def _item(sid: str = SID, **kw) -> dict:
    return {"id": sid, **kw}


def test_override_applied_when_source_says_always():
    p = _IncheonAdapter([_item()]).to_normalized(_item())
    out = overrides.apply_manual_override(p)
    assert out.application_end == date(2026, 12, 24)
    assert out.deadline_text == "2026.12.24.(목) 18:00까지"
    assert out.recruit_status == "open"
    # 원본은 건드리지 않는다
    assert p.application_end is None and p.deadline_text == "상시"


def test_override_skipped_once_source_gives_a_real_end():
    p = _IncheonAdapter([_item(end=date(2027, 1, 31), deadline="2027.1.31.까지")]).to_normalized(
        _item(end=date(2027, 1, 31), deadline="2027.1.31.까지")
    )
    out = overrides.apply_manual_override(p)
    assert out.application_end == date(2027, 1, 31)
    assert out.deadline_text == "2027.1.31.까지"


def test_other_programs_are_untouched():
    p = _IncheonAdapter([_item("111111111111")]).to_normalized(_item("111111111111"))
    out = overrides.apply_manual_override(p)
    assert out == p


def test_override_fields_are_real_normalized_fields():
    fields = set(NormalizedProgram.__dataclass_fields__)
    for key, ov in overrides.MANUAL_OVERRIDES.items():
        assert len(key) == 2, key
        unknown = set(ov) - fields - {"only_if_open_ended", "note"}
        assert not unknown, f"{key}: 알 수 없는 필드 {unknown}"


def _run(monkeypatch, items, existing):
    upserted: list[dict] = []
    patched: list[tuple[str, dict]] = []

    monkeypatch.setattr(pipeline, "adapters", lambda source="all": [_IncheonAdapter(items)])
    monkeypatch.setattr(pipeline.n, "today", lambda: TODAY)
    monkeypatch.setattr(pipeline.store, "sync_get", lambda: {})
    monkeypatch.setattr(pipeline.store, "sync_set", lambda *a, **kw: None)
    monkeypatch.setattr(pipeline.store, "staging_select", lambda stage, source=None, **kw: [])
    monkeypatch.setattr(pipeline.store, "staging_existing", lambda src, ids: dict(existing))
    monkeypatch.setattr(pipeline.store, "staging_upsert", lambda rows: upserted.extend(rows))
    monkeypatch.setattr(pipeline.store, "staging_patch", lambda src, sid, fields: patched.append((sid, fields)))
    monkeypatch.setattr(pipeline.store, "programs_existing", lambda src, ids: {sid: {"id": sid} for sid in ids})
    monkeypatch.setattr(pipeline.store, "programs_update", lambda pid, fields: None)

    report = pipeline.collect(source=SOURCE, recruit="open", dry_run=False)
    return report["sources"][0], upserted, patched


def _stored(item: dict, *, with_override: bool) -> dict:
    p = _IncheonAdapter([item]).to_normalized(item)
    if with_override:
        p = overrides.apply_manual_override(p)
    return {
        "source": SOURCE,
        "source_id": SID,
        "content_hash": pipeline.n.content_hash(item),
        "stage": "published",
        "normalized": p.to_json(),
        "raw_detail": None,
    }


def test_collect_writes_nothing_when_stored_normalized_already_has_override(monkeypatch):
    """SQL 로 보정된 normalized 와 지금 1차 가공 결과(보정 적용)가 같으면 '변동 없음'으로 끝난다."""
    item = _item()
    entry, upserted, patched = _run(monkeypatch, [item], {SID: _stored(item, with_override=True)})

    assert entry["counts"].get("unchanged") == 1
    assert entry["counts"].get("reparsed", 0) == 0
    assert upserted == []
    assert patched == []


def test_collect_reapplies_override_even_when_stored_row_has_always(monkeypatch):
    """보정이 아직 남지 않은 행(application_end null·상시)이어도 다시 뜨면 보정값으로 되돌린다."""
    item = _item()
    entry, upserted, _patched = _run(monkeypatch, [item], {SID: _stored(item, with_override=False)})

    assert entry["counts"].get("reparsed") == 1
    assert [r["source_id"] for r in upserted] == [SID]
    assert upserted[0]["normalized"]["application_end"] == "2026-12-24"
    assert upserted[0]["normalized"]["deadline_text"] == "2026.12.24.(목) 18:00까지"
    assert upserted[0]["normalized"]["recruit_status"] == "open"
