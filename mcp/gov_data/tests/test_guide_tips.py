from gov_data.core.pipeline import clean_guide

REVIEW = {
    "summary": "병원 원무과에서 바로 등록해 줬어요.",
    "site": "네이버 블로그",
    "url": "https://m.blog.naver.com/a/1",
    "date": "2026-09",
}


def test_tips_need_a_review_behind_them():
    ok, errs = clean_guide(
        {
            "reviews": [REVIEW],
            "tips": [{"text": "병원 원무과에서 대신 등록해 주는 곳이 많다고 해요.", "url": REVIEW["url"]}],
        }
    )
    assert not errs and ok["tips"][0]["url"] == REVIEW["url"]
    # 후기 목록에 없는 주소를 근거로 단 팁은 받지 않는다
    _, errs = clean_guide({"reviews": [REVIEW], "tips": [{"text": "팁", "url": "https://m.blog.naver.com/b/2"}]})
    assert errs


def test_reviews_checked_date():
    ok, errs = clean_guide({"reviews_checked": "2026-11-10"})
    assert not errs and ok == {"reviews_checked": "2026-11-10"}
    assert clean_guide({"reviews_checked": "어제"})[1]
