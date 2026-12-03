"""2차 가공 대기열 순서 — 최근 등록·수정 공고 먼저, 그 안에서 수요(조회수) 높은 것 먼저.

2026-11-24 실제 문제: `export-pending` 이 `collected_at` 오름차순(FIFO)이라 10,721건 백로그에서
몇 달 전에 수집만 되고 방치된 상시 사업이 하루 분량(80건)을 다 먹었다. 그 사이 새로 올라온 공고는
큐 뒤로 밀렸다. 순서를 점수(최신도 0.6 + 수요 0.4)로 바꾸고, MCP `staging_next` 와 같은 함수를 쓴다.
"""

from __future__ import annotations

from datetime import date

from gov_data.core import exchange, pipeline, priority

TODAY = date(2026, 11, 24)


def _row(sid: str, item_date: str | None = None, views: int | None = None, **kw) -> dict:
    norm = {
        "source": "gov24",
        "source_id": sid,
        "name": f"사업 {sid}",
        "url": f"https://example.go.kr/{sid}",
        "recruit_status": "open",
        "application_end": "2026-12-31",
        "extra": {"views": views} if views is not None else {},
    }
    row = {"source": "gov24", "source_id": sid, "content_hash": f"h-{sid}", "normalized": norm, "item_date": item_date}
    row.update(kw)
    return row


# ── 점수 ────────────────────────────────────────────────────
def test_new_notice_beats_old_backlog():
    """등록일이 최근인 공고는 조회수가 없어도 오래된 백로그보다 먼저다 (예전 FIFO 와 반대)."""
    recent = _row("recent", item_date="2026-11-24")
    old = _row("old", item_date="2026-01-05", views=50_000)
    assert priority.score(recent, TODAY) > priority.score(old, TODAY)
    assert priority.sort([old, recent], TODAY)[0]["source_id"] == "recent"


def test_high_demand_moves_ahead_within_recent_window():
    """같은 날 등록이면 조회수가 높은 것이 먼저 — 수요가 순서에 실제로 들어간다."""
    quiet = _row("quiet", item_date="2026-11-20", views=30)
    popular = _row("popular", item_date="2026-11-20", views=8_000)
    assert [r["source_id"] for r in priority.sort([quiet, popular], TODAY)] == ["popular", "quiet"]


def test_demand_can_outrank_a_slightly_older_notice():
    """한 달 전이라도 아주 많이 찾는 공고(조회 3만)는 어제 올라온 조회 0 공고를 앞설 수 있다."""
    fresh_quiet = _row("fresh", item_date="2026-11-23", views=0)
    month_popular = _row("month", item_date="2026-10-25", views=30_000)
    assert priority.score(month_popular, TODAY) > priority.score(fresh_quiet, TODAY)


def test_missing_dates_are_neutral_and_do_not_crash():
    """날짜를 못 읽은 건은 중립(0.5) — 가장 새 것도 가장 오래된 것도 아니게 둔다."""
    assert priority.recency(_row("x"), TODAY) == priority.UNKNOWN_RECENCY
    assert priority.score(_row("x"), TODAY) == round(priority.RECENT_WEIGHT * priority.UNKNOWN_RECENCY, 4)


def test_collected_at_is_used_when_source_dates_are_missing():
    row = _row("c", collected_at="2026-11-24T01:00:00+00:00")
    assert priority.posted_on(row) == date(2026, 11, 24)
    assert priority.recency(row, TODAY) == 1.0


def test_version_sources_without_views_are_ordered_by_recency():
    """조회수를 주지 않는 출처(복지로·K-Startup)는 수요 0 — 최신도만으로 줄을 세운다."""
    new = {"source": "bokjiro_local", "source_id": "n", "normalized": {"recruit_status": "always"}}
    new["item_date"] = "2026-11-22"
    old = {"source": "bokjiro_local", "source_id": "o", "normalized": {"recruit_status": "always"}}
    old["item_date"] = "2026-06-01"
    assert priority.demand(new["normalized"]) == 0.0
    assert [r["source_id"] for r in priority.sort([old, new], TODAY)] == ["n", "o"]


def test_reason_explains_the_order():
    info = priority.reason(_row("r", item_date="2026-11-14", views=1200), TODAY)
    assert info["posted_at"] == "2026-11-14"
    assert info["age_days"] == 10
    assert info["views"] == 1200
    assert 0 < info["score"] <= 1


# ── export-pending 이 실제로 그 순서로 뽑는가 ─────────────────────────
def test_refine_items_exports_in_priority_order(monkeypatch):
    rows = [
        _row("old", item_date="2026-02-01", views=0),
        _row("recent", item_date="2026-11-24", views=0),
        _row("popular", item_date="2026-11-24", views=5_000),
    ]
    seen: list[dict] = []

    def staging_select(stage, source=None, limit=10, select="*", extra=None, order=None, **kw):
        seen.append({"order": order, "limit": limit, "extra": extra})
        if (extra or {}).get("prev_normalized") == "not.is.null":
            return []
        return rows[:limit]

    monkeypatch.setattr(exchange.store, "staging_select", staging_select)
    monkeypatch.setattr(exchange.store, "programs_live", lambda src, ids: {})

    items, expired, _, _ = exchange._refine_items(3, today=TODAY)

    assert expired == 0
    assert [it["source_id"] for it in items] == ["popular", "recent", "old"]
    # 서버에도 최신순을 요청하고, 순서를 매길 수 있게 limit 보다 넓게 훑는다
    assert seen[0]["order"] == "item_date.desc.nullslast,collected_at.desc"
    assert seen[0]["limit"] > 3
    # 왜 먼저인지가 항목에 실린다
    assert items[0]["priority"]["views"] == 5_000


def test_refine_items_still_puts_changed_published_first(monkeypatch):
    """원문이 바뀐 공개 글은 새 공고보다 먼저 — 사이트에 실린 글이 낡은 채로 남지 않게."""
    changed = _row("changed", item_date="2025-12-01", prev_normalized={"name": "옛 이름"})
    fresh = _row("fresh", item_date="2026-11-24", views=9_000)

    def staging_select(stage, source=None, limit=10, select="*", extra=None, order=None, **kw):
        if (extra or {}).get("prev_normalized") == "not.is.null":
            return [changed]
        return [fresh]

    monkeypatch.setattr(exchange.store, "staging_select", staging_select)
    monkeypatch.setattr(exchange.store, "programs_live", lambda src, ids: {})

    items, _, _, _ = exchange._refine_items(5, today=TODAY)
    assert [it["source_id"] for it in items] == ["changed", "fresh"]
    assert items[0]["update_of"]["reason"] == "source"


def test_staging_next_uses_the_same_order(monkeypatch):
    """데스크톱 MCP 도 같은 순서 — 두 곳이 같은 대기열을 볼 때 순서가 갈리지 않게."""
    rows = [
        _row("old", item_date="2026-01-01", views=0),
        _row("new", item_date="2026-11-24", views=0),
    ]
    calls: list[dict] = []

    def staging_select(stage, source=None, limit=10, select="*", recruit=None, extra=None, order=None, **kw):
        calls.append({"order": order, "limit": limit})
        return [] if (extra or {}).get("prev_normalized") == "not.is.null" else rows

    monkeypatch.setattr(pipeline.store, "staging_select", staging_select)

    out = pipeline.staging_next(limit=2)

    assert [it["source_id"] for it in out["items"]] == ["new", "old"]
    assert calls[0]["order"] == "item_date.desc.nullslast,collected_at.desc"
    assert calls[0]["limit"] > 2  # 넓게 훑은 뒤 limit 만큼 고른다
