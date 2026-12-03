"""대기열 구성 — 원문 부실 건은 뽑기 전에 빼고, 수요(조회수) 있는 건에 절반을 먼저 배정한다.

2026-12-04 운영: 대기열 80건 중 53건(66%)이 부실·수요 미달·중복이라 하루 발행 상한(30건)에 4건 모자랐다.
그중 22건은 '원문 부실'(대상·지원 내용·신청 방법이 비어 있는 수준)이었고, 그 자리를 다른 건이 못 채웠다.

  · 원문 부실 — export-pending 이 뽑을 때 뺀다(영구 스킵 아님: 출처가 원문을 채우면 다시 본다)
  · 수요 우선 — 정부24 조회수가 확인된 건에 대기열의 절반(DEMAND_LANE_SHARE)을 먼저 준다
"""

from __future__ import annotations

from datetime import date

from gov_data.core import exchange
from gov_data.core import normalize as n

TODAY = date(2026, 12, 4)


def _row(sid: str, *, days_ago: int = 0, views: int | None = None, **raw) -> dict:
    """staging(normalized) 한 줄 — 원문 칸 길이를 조절해 부실/정상 건을 만든다."""
    norm = {
        "source": "gov24",
        "source_id": sid,
        "name": f"사업 {sid}",
        "url": f"https://example.go.kr/{sid}",
        "recruit_status": "open",
        "application_end": "2026-12-31",
        "target_raw": "만 19세 이상 34세 이하 무주택 청년으로 소득이 기준 중위소득 150% 이하인 분",
        "benefit_raw": "월 20만 원씩 최대 12개월 동안 지급합니다",
        "apply_raw": "정부24에서 온라인으로 신청하거나 주민센터에 방문해 신청서를 제출하면 됩니다",
        "extra": {"views": views} if views is not None else {},
    }
    norm.update(raw)
    return {
        "source": "gov24",
        "source_id": sid,
        "content_hash": f"h-{sid}",
        "recruit_status": "open",
        "item_date": "2026-12-04",
        "collected_at": "2026-12-04T00:00:00+00:00",
        "normalized": norm,
        "_days_ago": days_ago,
    }


def _patch(monkeypatch, new_rows: list[dict], changed_rows: list[dict] | None = None) -> None:
    """staging_select 를 두 묶음(원문 변경·새 건)으로 나눠 돌려준다."""
    changed_rows = changed_rows or []

    def staging_select(stage, source=None, limit=10, select="*", extra=None, **kw):
        rows = changed_rows if (extra or {}).get("prev_normalized") == "not.is.null" else new_rows
        return rows[:limit]

    monkeypatch.setattr(exchange.store, "staging_select", staging_select)
    monkeypatch.setattr(exchange.store, "programs_live", lambda src, ids: {})


# ── 원문 부실 ────────────────────────────────────────────────
def test_thin_notice_detection():
    assert n.is_thin_notice({"target_raw": "해당없음", "benefit_raw": "없음", "apply_raw": "방문"}) is True
    # 하나만 짧으면 부실로 보지 않는다 — 대상이 짧은 건 흔하다
    assert (
        n.is_thin_notice(
            {
                "target_raw": "청년",
                "benefit_raw": "월 20만 원씩 최대 12개월 지급합니다",
                "apply_raw": "정부24에서 온라인으로 신청서를 제출하면 되고, 주민센터에 방문해도 됩니다",
            }
        )
        is False
    )
    # 칸이 아예 없는 출처(복지로·K-Startup)는 판정하지 않는다
    assert n.is_thin_notice({"name": "복지로 사업"}) is False


def test_export_skips_thin_notices(monkeypatch):
    """원문 부실 건은 대기열에 싣지 않고, 그 자리는 다음 순서의 정상 건이 채운다."""
    rows = [
        _row("thin1", target_raw="해당없음", benefit_raw="없음", apply_raw="방문"),
        _row("good1"),
        _row("thin2", target_raw="", benefit_raw="", apply_raw=""),
        _row("good2"),
        _row("good3"),
    ]
    _patch(monkeypatch, rows)

    items, _expired, _notices, thin = exchange._refine_items(2, today=TODAY)

    assert thin == 2
    assert [it["source_id"] for it in items] == ["good1", "good2"]


def test_thin_count_reaches_the_report(monkeypatch):
    rows = [
        _row("thin1", target_raw="해당없음", benefit_raw="없음", apply_raw="방문"),
        _row("good1"),
    ]
    _patch(monkeypatch, rows)
    monkeypatch.setattr(exchange.store, "staging_count", lambda stage, source=None: 2)

    payload = exchange.build_pending(limit=3, guides=0, curated=0, with_evidence=False)

    assert payload["counts"]["thin_skipped"] == 1
    assert payload["counts"]["exported"] == 1
    assert "원문이 비어 있어 뺄 건: 1건" in exchange.pending_summary_markdown(payload)


# ── 수요 우선 ────────────────────────────────────────────────
def test_demand_lane_takes_half_of_the_queue(monkeypatch):
    """조회수 높은(수요 확인) 건은 최신도에서 밀려도 대기열 절반을 먼저 받는다."""
    # 최근 등록 + 조회수 없음 4건: 우선순위 점수만 보면 이 넷이 먼저다
    fresh = [_row(f"fresh{i}") for i in range(4)]
    # 오래됐지만 많이 찾는 2건 (조회수 600 — 점수는 새 건보다 낮다)
    wanted = [_row("wanted1", views=600), _row("wanted2", views=900)]
    _patch(monkeypatch, fresh + wanted)

    items, _e, _n, _t = exchange._refine_items(4, today=TODAY)
    picked = [it["source_id"] for it in items]

    assert len(picked) == 4
    assert "wanted1" in picked and "wanted2" in picked, "조회수 있는 건이 4칸 안에 들어야 한다"
    assert set(picked[:2]) == {"wanted1", "wanted2"}, "수요 우선 칸은 먼저 배정된다(그 안에서도 수요 순)"
    assert picked.index("wanted2") < picked.index("wanted1"), "조회수가 더 많은 건이 앞"
    assert picked[2:] == ["fresh0", "fresh1"], "나머지는 우선순위(최신) 순"


def test_demand_lane_does_not_starve_when_few_wanted(monkeypatch):
    """조회수 있는 건이 적으면 남는 칸은 그대로 우선순위 순으로 채운다 (칸이 비지 않는다)."""
    fresh = [_row(f"fresh{i}") for i in range(5)]
    wanted = [_row("wanted1", views=700)]
    _patch(monkeypatch, fresh + wanted)

    items, _e, _n, _t = exchange._refine_items(4, today=TODAY)
    picked = [it["source_id"] for it in items]

    assert len(picked) == 4
    assert picked[0] == "wanted1"
    assert picked[1:] == ["fresh0", "fresh1", "fresh2"]


def test_demand_lane_counts_only_above_threshold(monkeypatch):
    """500 미만 조회수는 '수요 있는 건'으로 세지 않는다 — 소규모 공고 몇십 회로는 수요 칸을 못 받는다."""
    _patch(monkeypatch, [_row("low", views=120)])
    monkeypatch.setattr(exchange.store, "staging_count", lambda stage, source=None: 1)
    low = exchange.build_pending(limit=5, guides=0, curated=0, with_evidence=False)
    assert low["counts"]["demand_lane"] == 0

    _patch(monkeypatch, [_row("high", views=600)])
    monkeypatch.setattr(exchange.store, "staging_count", lambda stage, source=None: 1)
    high = exchange.build_pending(limit=5, guides=0, curated=0, with_evidence=False)
    assert high["counts"]["demand_lane"] == 1
