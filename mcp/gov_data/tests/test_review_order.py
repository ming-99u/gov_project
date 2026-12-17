"""후기 재확인 순번 — 0건 글을 먼저 집는지 (2026-12-17, DB 없이 순수 계산만)."""

from gov_data.core import pipeline


def _row(pid: str, reviews: int, checked: str | None, views: int | None = None) -> dict:
    guide: dict = {"reviews": [{"summary": f"후기 {i}", "headline": "제목", "url": f"https://x.test/{pid}/{i}"} for i in range(reviews)]}
    if checked:
        guide["reviews_checked"] = checked
    return {"id": pid, "name": pid, "guide": guide, "views": views}


def test_zero_review_rows_come_first_even_if_checked_recently():
    rows = [
        _row("many", 3, "2026-11-01"),
        _row("zero-old", 0, "2026-12-01"),
        _row("zero-never", 0, None),
        _row("one", 1, "2026-10-01"),
    ]
    order = [r["id"] for r in pipeline.review_candidates_order(rows)]
    # 0건 글이 먼저 — 그중에서도 한 번도 찾아보지 않은 글이 가장 앞
    assert order[:2] == ["zero-never", "zero-old"]
    # 그다음은 후기가 있는 글: 찾아본 지 오래된 순
    assert order[2:] == ["one", "many"]


def test_views_break_ties_inside_same_check_date():
    rows = [
        _row("low", 0, "2026-12-01", views=1),
        _row("high", 0, "2026-12-01", views=900),
        _row("none", 0, "2026-12-01", views=None),
    ]
    order = [r["id"] for r in pipeline.review_candidates_order(rows)]
    assert order == ["high", "low", "none"]


def test_missing_or_malformed_guide_counts_as_zero_reviews():
    rows = [{"id": "a", "guide": None}, {"id": "b"}, {"id": "c", "guide": {"reviews": "nope"}}]
    order = [r["id"] for r in pipeline.review_candidates_order(rows)]
    assert sorted(order) == ["a", "b", "c"]  # 예외 없이 0건으로 다룬다
