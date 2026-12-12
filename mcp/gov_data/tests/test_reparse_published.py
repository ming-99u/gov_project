"""원문 지문이 그대로여도 파싱 규칙이 좋아지면 공개 글의 값을 다시 맞춘다 (2026-12-10).

지키려는 것
  1) 수집은 content_hash 가 같으면 그 건을 건너뛴다. 그래서 기간·분류·지역·첨부처럼
     **파싱 규칙을 고쳐서** 달라지는 값이 이미 공개된 글에는 영영 닿지 않았다.
     지문이 같아도 다시 가공해 보고, 값이 달라졌으면 재가공 대기(stage=normalized)로 되돌린다.
  2) 값이 그대로면 아무것도 쓰지 않는다(unchanged) — 규칙을 고치지 않은 날의 비용은 CPU 뿐이다.
  3) 상세를 보관해 둔 건은 그 상세를 다시 합쳐 같은 모양으로 비교한다. 상세를 새로 부르지 않고,
     상세가 빠진 모양(needs_detail)으로는 덮지 않는다.
  4) 규칙을 고친 날 전부가 한꺼번에 몰리지 않게 출처당 상한(MAX_REPARSE_PER_SOURCE)까지만 본다.
"""

from __future__ import annotations

from datetime import date

from gov_data.core import pipeline
from gov_data.core.adapter import ListPage, NormalizedProgram, SourceAdapter

TODAY = date(2026, 12, 10)


class _Adapter(SourceAdapter):
    """목록 단계에서 끝나는 출처 — to_normalized 가 item 의 end_hint 를 읽는다(= 나중에 좋아진 파싱 규칙)."""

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
            application_end=item.get("end_hint"),
            recruit_status="open",
        )


class _DetailAdapter(_Adapter):
    """상세를 부르는 출처 — 목록만으로는 needs_detail 이 남는다."""

    has_detail = True

    def to_normalized(self, item: dict) -> NormalizedProgram:
        p = super().to_normalized(item)
        p.needs_detail = True  # 상세를 받아야 종료일이 확정되는 출처
        return p

    def merge_detail(self, prog: NormalizedProgram, d: dict) -> NormalizedProgram:
        prog.application_end = d.get("end")
        prog.needs_detail = False
        return prog


def _item(sid: str, *, end: date | None = date(2026, 12, 31)) -> dict:
    return {"id": sid, "end_hint": end}


def _existing(
    sid: str,
    item: dict,
    *,
    stage: str = "published",
    raw_detail: dict | None = None,
    adapter_cls=_Adapter,
    **norm,
) -> dict:
    """저장된 staging 행 — 지문은 지금 목록 항목과 같다(원문이 안 바뀐 상태).

    저장된 1차 가공본은 **지금 코드가 만드는 모양**을 기준으로 하고, 예전 규칙이 읽은 값만 바꿔 둔다
    (application_end 기본 2026-12-20 = 예전 규칙, 지금 규칙은 목록의 end_hint).
    """
    ad = adapter_cls([item])
    p = ad.to_normalized(item)
    if raw_detail is not None:
        p = ad.merge_detail(p, raw_detail)
    normalized = {**p.to_json(), "application_end": "2026-12-20", **norm}
    return {
        "source": "kstartup",
        "source_id": sid,
        "content_hash": pipeline.n.content_hash(item),
        "stage": stage,
        "normalized": normalized,
        "raw_detail": raw_detail,
    }


def _run(monkeypatch, items, *, existing=None, adapter_cls=_Adapter, closed=None):
    upserted: list[dict] = []
    patched: list[tuple[str, dict]] = []
    closed = closed if closed is not None else []

    monkeypatch.setattr(pipeline, "adapters", lambda source="all": [adapter_cls(items)])
    monkeypatch.setattr(pipeline.n, "today", lambda: TODAY)
    monkeypatch.setattr(pipeline.store, "sync_get", lambda: {})
    monkeypatch.setattr(pipeline.store, "sync_set", lambda *a, **kw: None)
    monkeypatch.setattr(pipeline.store, "staging_select", lambda stage, source=None, **kw: [])
    monkeypatch.setattr(pipeline.store, "staging_existing", lambda src, ids: dict(existing or {}))
    monkeypatch.setattr(pipeline.store, "staging_upsert", lambda rows: upserted.extend(rows))
    monkeypatch.setattr(pipeline.store, "staging_patch", lambda src, sid, fields: patched.append((sid, fields)))
    monkeypatch.setattr(pipeline.store, "programs_existing", lambda src, ids: {sid: {"id": sid} for sid in ids})
    monkeypatch.setattr(pipeline.store, "programs_update", lambda pid, fields: closed.append((pid, fields)))

    report = pipeline.collect(source="kstartup", recruit="open", dry_run=False)
    return report["sources"][0], upserted, patched


def test_parse_fix_reaches_published_post_even_when_hash_is_same(monkeypatch):
    items = [_item("A")]
    entry, upserted, patched = _run(monkeypatch, items, existing={"A": _existing("A", items[0])})

    assert entry["counts"]["reparsed"] == 1
    assert entry["counts"].get("unchanged", 0) == 0
    assert [row["source_id"] for row in upserted] == ["A"]
    assert upserted[0]["stage"] == "normalized"  # 재가공 대기로 돌려보낸다 — 해설도 새 값으로 다시 만든다
    assert upserted[0]["normalized"]["application_end"] == "2026-12-31"
    assert upserted[0]["content_hash"] == pipeline.n.content_hash(items[0])  # 원문 지문은 그대로
    # 변경 이력(publish 가 남긴다)을 위해 이전 1차 가공본을 보관한다
    assert [sid for sid, _ in patched] == ["A"]
    assert patched[0][1]["prev_normalized"]["application_end"] == "2026-12-20"


def test_same_parse_result_writes_nothing(monkeypatch):
    items = [_item("A")]
    same = _existing("A", items[0], application_end="2026-12-31")
    entry, upserted, patched = _run(monkeypatch, items, existing={"A": same})

    assert entry["counts"]["unchanged"] == 1
    assert entry["counts"].get("reparsed", 0) == 0
    assert upserted == []
    assert patched == []


def test_not_published_rows_are_left_alone(monkeypatch):
    """아직 공개 전(normalized·filtered)인 행은 건드리지 않는다 — 공개될 때 지금 규칙으로 만든다."""
    items = [_item("A")]
    entry, upserted, _patched = _run(monkeypatch, items, existing={"A": _existing("A", items[0], stage="normalized")})

    assert entry["counts"]["unchanged"] == 1
    assert upserted == []


def test_stored_detail_is_merged_before_comparing(monkeypatch):
    """상세를 보관한 건 — 상세를 새로 부르지 않고 다시 합쳐 비교한다(조회 한도 0).

    목록만 보면 종료일이 없다(지금 규칙은 목록에서 못 읽는다). 보관한 상세를 합치지 않으면
    저장된 값(12-31)과 달라 보여 재공개해 버린다 — 합쳐서 같으면 아무것도 쓰지 않는다.
    """
    item = {"id": "A", "end_hint": None}
    detail = {"end": date(2026, 12, 31)}  # 상세에서 확정된 종료일
    row = _existing("A", item, raw_detail=detail, application_end="2026-12-31")
    entry, upserted, _patched = _run(monkeypatch, [item], existing={"A": row}, adapter_cls=_DetailAdapter)

    assert entry["counts"].get("unchanged", 0) == 1
    assert upserted == []


def test_reparse_does_not_publish_without_detail(monkeypatch):
    """상세가 있어야 모양이 맞는 건(needs_detail)은 보관 상세가 없으면 건드리지 않는다."""
    items = [_item("A")]
    row = _existing("A", items[0], needs_detail=True)
    entry, upserted, _patched = _run(monkeypatch, items, existing={"A": row}, adapter_cls=_DetailAdapter)

    assert entry["counts"]["unchanged"] == 1
    assert upserted == []


def test_reparse_is_capped_per_source(monkeypatch):
    monkeypatch.setattr(pipeline, "MAX_REPARSE_PER_SOURCE", 1)
    items = [_item("A"), _item("B"), _item("C")]
    existing = {row["id"]: _existing(row["id"], row) for row in items}
    entry, upserted, _patched = _run(monkeypatch, items, existing=existing)

    assert entry["counts"]["reparsed"] == 1
    assert len(upserted) == 1
    assert entry["counts"]["unchanged"] == 2


def test_reparsed_closed_post_is_brought_down_not_republished(monkeypatch):
    """다시 가공해 보니 이미 마감이면 재공개하지 않고 마감 정리로 넘긴다."""
    item = {"id": "A", "end_hint": date(2026, 12, 1)}  # 오늘(12-10)보다 앞선 종료일
    closed: list[tuple[str, dict]] = []
    entry, upserted, _patched = _run(monkeypatch, [item], existing={"A": _existing("A", item)}, closed=closed)

    assert entry["counts"]["skip_closed"] == 1
    assert entry["counts"]["closed_published"] == 1
    assert upserted == []
    assert [pid for pid, _ in closed] == ["A"]
