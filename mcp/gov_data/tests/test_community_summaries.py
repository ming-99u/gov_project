"""해설의 웹 후기 → 후기 게시판 글 (026·032).

지키려는 것 (docs/refine-rules.md 9항, 2026-11-30 개편)
  1) **후기 1건 = 글 1건** — 서로 다른 사람의 후기를 한 글로 합치지 않는다
  2) 본문은 guide.reviews[].summary 그대로 — 도입·마무리 문구를 붙이거나 어미를 바꾸지 않고, 팁을 섞지 않는다
  3) 제목은 headline. 없으면(옛 기준 후기) 본문 첫 문장
  4) 글은 '웹 후기' 로 표시된다 — 원문 링크·사이트 이름은 글에 없다
  5) 같은 원문을 두 사업에 싣지 않는다
  6) 해설에서 빠진 후기의 글은 지우지 않고 숨긴다. 옛 글(사업별 1건)은 후기별 글로 물려 쓴다
  7) 032 마이그레이션 전 DB(칸 없음)에서도 해설 저장·가공은 그대로 끝난다(건너뜀만 남긴다)
  8) 옛 기준으로 적힌 후기가 있는 글이 후기 재확인 순번의 맨 앞에 온다(재수집)
"""

from __future__ import annotations

from gov_data.core import exchange, pipeline, reviews, store

GUIDE = {
    "quick": {"who": "만 19~34세 청년", "amount": "월 최대 20만 원", "when": "상시"},
    "reviews": [
        {
            "summary": "온라인으로 넣고 3주 만에 입금됐어요. 등본은 미리 떼어 뒀어요.",
            "headline": "온라인 신청, 3주 만에 입금",
            "site": "네이버 블로그",
            "url": "https://b.com/1",
            "date": "2026-09",
        },
        {
            "summary": "주민센터 가서 신청함. 창구에서 통장 사본 달라고 해서 다시 다녀옴.",
            "headline": "통장 사본 때문에 두 번 감",
            "site": "티스토리",
            "url": "https://b.com/2",
            "date": "2026-10",
        },
    ],
    "tips": [{"text": "등본은 미리 떼어 두면 한 번에 끝나요.", "url": "https://b.com/1"}],
    "site_tips": [{"text": "현금영수증을 꼭 챙기세요."}],
    "reviews_checked": "2026-12-02",
}
KEY1 = pipeline.review_source_key("https://b.com/1")
KEY2 = pipeline.review_source_key("https://b.com/2")


class FakeCommunity:
    """community_posts 의 웹 후기 글 — store 함수와 같은 모양으로 답한다."""

    def __init__(self, rows: list[dict] | None = None):
        self.rows = rows or []
        self.writes: list[tuple] = []

    def rows_for(self, program_id):
        return [r for r in self.rows if r["program_id"] == program_id]

    def all(self, limit=5000):
        return list(self.rows)

    def keys_elsewhere(self, keys, program_id):
        return {
            r["source_key"]
            for r in self.rows
            if r.get("source_key") in keys and r["program_id"] != program_id and not r.get("is_hidden")
        }

    def insert(self, program_id, post, *, program_name=None, program_slug=None):
        self.writes.append(("insert", program_id, post["title"]))
        self.rows.append(
            {
                "id": f"post-{len(self.rows) + 1}",
                "program_id": program_id,
                "program_name": program_name,
                "is_hidden": False,
                "author_label": store.SUMMARY_AUTHOR,
                **post,
            }
        )

    def update(self, post_id, post):
        self.writes.append(("update", post_id, post["title"]))
        row = next(r for r in self.rows if r["id"] == post_id)
        row.update({**post, "is_hidden": False, "author_label": store.SUMMARY_AUTHOR})

    def hide(self, post_id):
        self.writes.append(("hide", post_id))
        next(r for r in self.rows if r["id"] == post_id)["is_hidden"] = True


def _install(monkeypatch, fake: FakeCommunity):
    monkeypatch.setattr(pipeline.store, "community_summary_rows", fake.rows_for)
    monkeypatch.setattr(pipeline.store, "community_summary_all", fake.all)
    monkeypatch.setattr(pipeline.store, "community_summary_keys_elsewhere", fake.keys_elsewhere)
    monkeypatch.setattr(pipeline.store, "community_summary_insert", fake.insert)
    monkeypatch.setattr(pipeline.store, "community_summary_update", fake.update)
    monkeypatch.setattr(pipeline.store, "community_summary_hide", fake.hide)


def _legacy(program_id="p1", **kw):
    """사업별 1건이던 때의 글 — source_key 가 없고 라벨이 옛 것이다."""
    return {
        "id": "post-old",
        "program_id": program_id,
        "title": "청년 월세 지원 신청하고 받기까지",
        "content": "제가 겪은 그대로 적어요. 온라인 신청 후 3주 만에 입금됐어요.\n\n덧붙이면, 등본은 미리 떼어 두면 돼요.",
        "is_hidden": False,
        "author_label": "익명(evan)",
        "source_key": None,
        **kw,
    }


# ── 글 만들기 ───────────────────────────────────────────────
def test_author_label_says_web_review():
    assert store.SUMMARY_AUTHOR == "웹 후기"


def test_one_post_per_review_with_summary_as_is():
    posts = pipeline.community_review_posts(GUIDE, "청년 월세 지원")
    assert [p["source_key"] for p in posts] == [KEY1, KEY2]
    # 제목은 headline, 본문은 summary 그대로 — 붙임말·팁이 섞이지 않고 말투도 후기마다 그대로다
    assert posts[0] == {
        "source_key": KEY1,
        "title": "온라인 신청, 3주 만에 입금",
        "content": "온라인으로 넣고 3주 만에 입금됐어요. 등본은 미리 떼어 뒀어요.",
    }
    assert posts[1]["content"] == "주민센터 가서 신청함. 창구에서 통장 사본 달라고 해서 다시 다녀옴."
    blob = "\n".join(p["title"] + p["content"] for p in posts)
    assert "현금영수증" not in blob and "한 번에 끝나요" not in blob  # 팁은 싣지 않는다
    for word in ("네이버", "티스토리", "b.com", "http"):  # 원문 링크·사이트 이름도 없다
        assert word not in blob


def test_title_falls_back_to_first_sentence_without_headline():
    guide = {
        "reviews": [
            {"summary": "서류를 사진 캡처로 냈다가 보완 요청 받았어. 다시 내고 나서야 문자가 왔음.", "url": "https://b.com/1"},
            {
                "summary": "둘째 낳고 원주시 출산지원금 신청했는데, 동사무소에서 출생신고하면서 한 번에 끝나는 줄 알았더니 보건소를 따로 가야 했음.",
                "url": "https://b.com/2",
            },
        ]
    }
    first, second = pipeline.community_review_posts(guide, "사업")
    assert first["title"] == "서류를 사진 캡처로 냈다가 보완 요청 받았어"
    assert second["title"].endswith("…") and len(second["title"]) <= pipeline.REVIEW_TITLE_FALLBACK_MAX + 1
    assert second["content"].startswith(second["title"].rstrip("…"))


def test_posts_are_stable_and_skip_unusable_reviews():
    assert pipeline.community_review_posts(GUIDE, "청년 월세 지원") == pipeline.community_review_posts(GUIDE, "청년 월세 지원")
    assert pipeline.community_review_posts(None, "사업") == []
    assert pipeline.community_review_posts({"tips": [{"text": "팁만 있는 해설"}]}, "사업") == []
    guide = {
        "reviews": [
            {"summary": "  ", "url": "https://b.com/1"},  # 내용 없음
            {"summary": "주소 없이 적힌 글."},  # 어느 글에서 왔는지 모른다
            {"summary": "같은 글 첫 번째.", "url": "https://b.com/3"},
            {"summary": "같은 글 두 번째.", "url": "https://b.com/3"},  # 같은 원문은 한 번만
        ]
    }
    assert [p["content"] for p in pipeline.community_review_posts(guide, "사업")] == ["같은 글 첫 번째."]


# ── 규격 검증 ───────────────────────────────────────────────
def test_clean_guide_keeps_headline_and_allows_longer_summary():
    long_summary = "가" * 650 + "요."
    guide, errs = pipeline.clean_guide(
        {
            "reviews": [
                {"summary": long_summary, "headline": "제목 한 줄", "site": "네이버 블로그", "url": "https://b.com/1", "date": "2026-09"},
                {"summary": "옛 기준 후기도 그대로 저장돼요.", "site": "티스토리", "url": "https://b.com/2", "date": "2026-10"},
            ]
        }
    )
    assert errs == []
    assert guide["reviews"][0]["headline"] == "제목 한 줄" and guide["reviews"][0]["summary"] == long_summary
    assert "headline" not in guide["reviews"][1]


def test_clean_guide_rejects_hearsay_and_source_words():
    def errors(summary, headline="제목"):
        review = {"summary": summary, "headline": headline, "site": "네이버 블로그", "url": "https://b.com/1", "date": "2026-09"}
        return pipeline.clean_guide({"reviews": [review]})[1]

    assert any("3인칭·전언" in e for e in errors("온라인 신청 후 3주 만에 입금됐다는 후기예요."))
    assert any("출처 표현" in e for e in errors("글쓴이는 주민센터에서 신청했어요."))
    assert any("headline" in e and "출처 표현" in e for e in errors("신청했어요.", headline="https://b.com/1 정리"))
    assert any("headline" in e and "3인칭·전언" in e for e in errors("신청했어요.", headline="난자를 냉동한 분의 이야기"))
    assert any("700자" in e for e in errors("가" * 701))
    # 본인이 겪은 일을 자기 말로 적은 글은 통과한다
    assert errors("결과까지 두세 달 걸린다고 해서 미리 넣었는데 2주 만에 승인됐어요.") == []


# ── 계획(무엇을 쓸지) ────────────────────────────────────────
def test_plan_creates_updates_hides():
    desired = pipeline.community_review_posts(GUIDE, "청년 월세 지원")
    plan = pipeline.plan_review_posts([], desired)
    assert len(plan["create"]) == 2 and not plan["update"] and not plan["hide"]

    current = {"id": "a", "is_hidden": False, "author_label": "웹 후기", **desired[0]}
    stale = {"id": "b", "is_hidden": False, "author_label": "웹 후기", **desired[1], "content": "옛 본문"}
    gone = {"id": "c", "is_hidden": False, "author_label": "웹 후기", "source_key": "gone", "title": "t", "content": "c"}
    plan = pipeline.plan_review_posts([current, stale, gone], desired)
    assert plan["unchanged"] == 1
    assert plan["update"] == [("b", desired[1])]
    assert plan["hide"] == ["c"] and not plan["create"]


def test_plan_reuses_legacy_post_then_creates_the_rest():
    """사업별 1건이던 옛 글은 첫 후기에 물려준다 — 글 id 가 그대로라 댓글이 남는다."""
    desired = pipeline.community_review_posts(GUIDE, "청년 월세 지원")
    plan = pipeline.plan_review_posts([_legacy()], desired)
    assert plan["update"] == [("post-old", desired[0])]
    assert plan["create"] == [desired[1]] and plan["hide"] == []


def test_plan_skips_review_already_posted_under_another_program():
    desired = pipeline.community_review_posts(GUIDE, "청년 월세 지원")
    plan = pipeline.plan_review_posts([], desired, taken={KEY1})
    assert plan["duplicate"] == 1 and plan["create"] == [desired[1]]


def test_plan_unhides_and_fixes_label():
    desired = pipeline.community_review_posts(GUIDE, "청년 월세 지원")[:1]
    hidden = {"id": "a", "is_hidden": True, "author_label": "웹 후기", **desired[0]}
    assert pipeline.plan_review_posts([hidden], desired)["update"] == [("a", desired[0])]
    old_label = {"id": "a", "is_hidden": False, "author_label": "익명(evan)", **desired[0]}
    assert pipeline.plan_review_posts([old_label], desired)["update"] == [("a", desired[0])]


# ── 저장(동기화) ────────────────────────────────────────────
def test_sync_creates_one_post_per_review_then_leaves_alone(monkeypatch):
    fake = FakeCommunity()
    _install(monkeypatch, fake)
    out = pipeline.sync_community_summary("p1", GUIDE, "청년 월세 지원", "youth-rent")
    assert out["action"] == "created" and out["created"] == 2
    assert [r["title"] for r in fake.rows] == ["온라인 신청, 3주 만에 입금", "통장 사본 때문에 두 번 감"]
    assert all(r["author_label"] == "웹 후기" and r["program_name"] == "청년 월세 지원" for r in fake.rows)

    out = pipeline.sync_community_summary("p1", GUIDE, "청년 월세 지원", "youth-rent")
    assert out["action"] == "unchanged" and out["unchanged"] == 2
    assert len(fake.writes) == 2  # 두 번째 실행은 아무것도 쓰지 않는다


def test_sync_rewrites_legacy_merged_post(monkeypatch):
    fake = FakeCommunity([_legacy()])
    _install(monkeypatch, fake)
    out = pipeline.sync_community_summary("p1", GUIDE, "청년 월세 지원", "youth-rent")
    assert out["updated"] == 1 and out["created"] == 1
    old = next(r for r in fake.rows if r["id"] == "post-old")
    assert old["author_label"] == "웹 후기" and old["source_key"] == KEY1
    assert old["content"] == "온라인으로 넣고 3주 만에 입금됐어요. 등본은 미리 떼어 뒀어요."


def test_sync_hides_when_reviews_disappear(monkeypatch):
    fake = FakeCommunity()
    _install(monkeypatch, fake)
    pipeline.sync_community_summary("p1", GUIDE, "청년 월세 지원")
    out = pipeline.sync_community_summary("p1", {"quick": {"who": "청년"}}, "청년 월세 지원")
    assert out["action"] == "hidden" and out["hidden"] == 2
    assert all(r["is_hidden"] for r in fake.rows)


def test_sync_does_not_repeat_review_posted_under_another_program(monkeypatch):
    """같은 사연이 생계급여·주거급여 두 글에 실리던 일(2026-11-30 점검)을 막는다."""
    fake = FakeCommunity()
    _install(monkeypatch, fake)
    pipeline.sync_community_summary("p1", GUIDE, "생계급여")
    out = pipeline.sync_community_summary("p2", GUIDE, "주거급여")
    assert out["duplicate"] == 2 and out["created"] == 0
    assert {r["program_id"] for r in fake.rows} == {"p1"}


def test_sync_skips_without_migration(monkeypatch):
    def boom(*a, **k):
        raise RuntimeError("Supabase 400: PGRST204 column source_key does not exist")

    _install(monkeypatch, FakeCommunity())
    monkeypatch.setattr(pipeline.store, "community_summary_rows", boom)
    out = pipeline.sync_community_summary("p1", GUIDE, "사업")
    assert "032_community_web_reviews.sql" in out["skipped"]


# ── 백필 ────────────────────────────────────────────────────
def _programs(monkeypatch, rows, recent=None):
    """programs_with_guide 가짜 — order 를 넘겨 부르면 '최근 발행 글' 목록으로 답한다."""

    def fake(limit, category=None, order=None):
        return (recent if order and recent is not None else rows)

    monkeypatch.setattr(pipeline.store, "programs_with_guide", fake)


def test_seed_splits_legacy_posts_and_fills_missing(monkeypatch):
    fake = FakeCommunity([_legacy("old")])
    _install(monkeypatch, fake)
    other = {"reviews": [{"summary": "다른 사업에서 겪은 일을 적었어요.", "headline": "다른 글", "url": "https://b.com/9"}]}
    _programs(
        monkeypatch,
        [
            {"id": "old", "name": "옛 글", "slug": "old-slug", "guide": GUIDE},
            {"id": "new", "name": "새 글", "slug": "new-slug", "guide": other},
            {"id": "empty", "name": "후기 없는 글", "guide": {"quick": {"who": "청년"}}},
        ],
    )
    out = pipeline.community_summary_seed(limit=10)
    assert out["count"] == 2 and out["updated"] == 1 and out["created"] == 2 and out["checked"] == 2
    assert {i["program_id"] for i in out["items"]} == {"old", "new"}
    assert all(r["author_label"] == "웹 후기" and r["source_key"] for r in fake.rows)

    again = pipeline.community_summary_seed(limit=10)
    assert again["count"] == 0 and again["already_ok"] == 2


def test_seed_gives_duplicate_review_to_first_program_only(monkeypatch):
    fake = FakeCommunity()
    _install(monkeypatch, fake)
    _programs(
        monkeypatch,
        [{"id": "p1", "name": "생계급여", "guide": GUIDE}, {"id": "p2", "name": "주거급여", "guide": GUIDE}],
    )
    out = pipeline.community_summary_seed(limit=10)
    assert out["created"] == 2 and out["count"] == 1  # 두 번째 사업은 쓸 것이 없다
    assert {r["program_id"] for r in fake.rows} == {"p1"}


def test_seed_hides_posts_whose_reviews_left_the_guide(monkeypatch):
    fake = FakeCommunity()
    _install(monkeypatch, fake)
    _programs(monkeypatch, [{"id": "p1", "name": "사업", "guide": GUIDE}])
    pipeline.community_summary_seed(limit=10)
    _programs(monkeypatch, [{"id": "p1", "name": "사업", "guide": {"tips": [{"text": "팁만 남음"}]}}])
    out = pipeline.community_summary_seed(limit=10)
    assert out["hidden"] == 2 and all(r["is_hidden"] for r in fake.rows)


def test_seed_dry_run_writes_nothing(monkeypatch):
    fake = FakeCommunity()
    _install(monkeypatch, fake)
    _programs(monkeypatch, [{"id": "new", "name": "새 글", "guide": GUIDE}])
    out = pipeline.community_summary_seed(limit=5, dry_run=True)
    assert out["count"] == 1 and out["items"][0]["mode"] == "create"
    assert out["items"][0]["titles"] == ["온라인 신청, 3주 만에 입금", "통장 사본 때문에 두 번 감"]
    assert fake.writes == []


def test_seed_reports_missing_migration(monkeypatch):
    def boom(limit=5000):
        raise RuntimeError("Supabase 400: PGRST204 column source_key does not exist")

    _install(monkeypatch, FakeCommunity())
    monkeypatch.setattr(pipeline.store, "community_summary_all", boom)
    out = pipeline.community_summary_seed(limit=5)
    assert out["count"] == 0 and "032_community_web_reviews.sql" in out["error"]


def test_seed_reads_newest_posts_first(monkeypatch):
    """새로 발행된 글은 조회수가 0 이라 조회 우선 목록 뒤로 밀렸다 — 이제 최신 글부터 본다(2026-12-05)."""
    fake = FakeCommunity()
    _install(monkeypatch, fake)
    popular = [{"id": "old", "name": "조회 많은 글", "guide": GUIDE}]
    recent = [{"id": "fresh", "name": "오늘 발행", "guide": GUIDE}]
    _programs(monkeypatch, popular, recent=recent)
    out = pipeline.community_summary_seed(limit=1)
    assert out["count"] == 1 and out["items"][0]["program_id"] == "fresh"
    assert {r["program_id"] for r in fake.rows} == {"fresh"}


def test_seed_falls_back_to_popular_posts(monkeypatch):
    """최근 글에서 더 쓸 것이 없으면 남는 자리만큼 조회 많은 글의 빈 후기를 채운다(기존 백필 유지)."""
    fake = FakeCommunity()
    _install(monkeypatch, fake)
    _programs(
        monkeypatch,
        [{"id": "old", "name": "옛 글", "guide": GUIDE}],
        recent=[{"id": "quiet", "name": "후기 없는 새 글", "guide": {"quick": {"who": "청년"}}}],
    )
    out = pipeline.community_summary_seed(limit=5)
    assert out["count"] == 1 and out["items"][0]["program_id"] == "old"


def test_seed_checks_a_post_once_when_it_appears_in_both_lists(monkeypatch):
    fake = FakeCommunity()
    _install(monkeypatch, fake)
    row = {"id": "p1", "name": "사업", "guide": GUIDE}
    _programs(monkeypatch, [row], recent=[row])
    out = pipeline.community_summary_seed(limit=5)
    assert out["checked"] == 1 and out["created"] == 2


# ── 재수집 순번 ─────────────────────────────────────────────
OLD_GUIDE = {
    "reviews": [{"summary": "주민센터에서 신청했고 2주 뒤에 들어왔어요.", "site": "네이버 블로그", "url": "https://b.com/1", "date": "2026-09"}],
    "reviews_checked": "2026-11-24",
}


def test_reviews_need_recollect_only_for_old_rule_reviews():
    assert pipeline.reviews_need_recollect(OLD_GUIDE) is True
    assert pipeline.reviews_need_recollect({**OLD_GUIDE, "reviews_checked": None}) is True
    assert pipeline.reviews_need_recollect(GUIDE) is False  # 제목이 다 달려 있다
    # 옛 코드가 새 규칙으로 저장해 제목이 떨어져 나간 후기도 다시 수집한다 (날짜와 상관없다)
    assert pipeline.reviews_need_recollect({**OLD_GUIDE, "reviews_checked": "2026-12-01"}) is True
    assert pipeline.reviews_need_recollect({"reviews_checked": "2026-11-01"}) is False  # 후기가 없다


def test_clean_guide_requires_headline_after_rule_change():
    review = {"summary": "주민센터에서 신청했고 2주 뒤에 들어왔어요.", "site": "네이버 블로그", "url": "https://b.com/1", "date": "2026-09"}
    # 옛 후기를 이어 쓰는 저장은 그대로 통과한다
    guide, errs = pipeline.clean_guide({"reviews": [review], "reviews_checked": "2026-11-24"})
    assert errs == [] and guide["reviews"][0]["summary"] == review["summary"]
    # 개편 뒤에 찾아본 후기는 제목이 있어야 한다
    _, errs = pipeline.clean_guide({"reviews": [review], "reviews_checked": "2026-12-01"})
    assert any("headline 없음" in e for e in errs)
    _, errs = pipeline.clean_guide({"reviews": [{**review, "headline": "방문 신청, 2주 뒤 입금"}], "reviews_checked": "2026-12-01"})
    assert errs == []
    # 후기가 없으면 날짜만 적어도 된다
    assert pipeline.clean_guide({"quick": {"who": "a", "amount": "b", "when": "c"}, "reviews_checked": "2026-12-01"})[1] == []


def test_guide_next_refresh_puts_old_rule_reviews_first(monkeypatch):
    old = {"id": "old", "name": "옛 후기 글", "guide": OLD_GUIDE}
    fresh = {"id": "fresh", "name": "새 후기 글", "guide": GUIDE}
    due = {"id": "due", "name": "찾아본 지 오래된 글", "guide": {"reviews_checked": "2026-10-01"}}
    monkeypatch.setattr(pipeline.store, "programs_with_reviews", lambda category=None: [fresh, old])
    monkeypatch.setattr(pipeline.store, "programs_review_due", lambda limit, category=None: [due, old])
    monkeypatch.setattr(pipeline.store, "staging_normalized", lambda source, ids: {})
    out = pipeline.guide_next(limit=2, refresh=True)
    assert [i["id"] for i in out["items"]] == ["old", "due"]
    assert "reviews_recollect" in out["items"][0] and "reviews_recollect" not in out["items"][1]


def test_guide_next_refresh_survives_review_lookup_failure(monkeypatch):
    def boom(category=None):
        raise RuntimeError("PGRST")

    due = {"id": "due", "name": "글", "guide": {"reviews_checked": "2026-10-01"}}
    monkeypatch.setattr(pipeline.store, "programs_with_reviews", boom)
    monkeypatch.setattr(pipeline.store, "programs_review_due", lambda limit, category=None: [due])
    monkeypatch.setattr(pipeline.store, "staging_normalized", lambda source, ids: {})
    assert [i["id"] for i in pipeline.guide_next(limit=3, refresh=True)["items"]] == ["due"]


def test_reopen_posts_reads_current_review_originals(monkeypatch):
    pages = {"https://b.com/1": "가" * 300, "https://b.com/gone": ""}

    def fake_fetch(url, client=None, max_chars=3500):
        if url == "https://b.com/404":
            return {"url": url, "text": "", "chars": 0, "error": "HTTP 404"}
        return {"url": url, "text": pages[url], "chars": len(pages[url])}

    monkeypatch.setattr(reviews, "fetch_post", fake_fetch)
    out = reviews.reopen_posts(["https://b.com/1", "https://b.com/1", "https://b.com/gone", "https://b.com/404", "http://x"])
    assert [o["url"] for o in out] == ["https://b.com/1", "https://b.com/gone", "https://b.com/404"]
    assert "error" not in out[0] and out[0]["chars"] == 300
    assert "짧음" in out[1]["error"] and out[2]["error"] == "HTTP 404"


# ── guide_save 가 함께 채운다 ────────────────────────────────
def test_guide_save_syncs_review_posts(monkeypatch):
    fake = FakeCommunity()
    _install(monkeypatch, fake)
    written: list[dict] = []
    monkeypatch.setattr(pipeline.store, "program_guide", lambda pid: None)
    monkeypatch.setattr(
        pipeline.store,
        "program_get",
        lambda pid, select="id,guide": {"id": pid, "name": "청년 월세 지원", "slug": "youth-rent"},
    )
    monkeypatch.setattr(pipeline.store, "programs_update", lambda pid, fields: written.append(fields))
    monkeypatch.setattr(pipeline.store, "detail_columns_missing", lambda: False)

    out = pipeline.guide_save([{"id": "p1", "guide": GUIDE}])
    assert out["saved"] == 1
    assert out["community_summaries"][0]["action"] == "created" and out["community_summaries"][0]["created"] == 2
    assert written[0]["guide"]["reviews"][0]["headline"] == "온라인 신청, 3주 만에 입금"


# ── apply-refined(깃허브 액션) 도 같은 일을 한다 ──────────────
def test_apply_guides_reports_summary_action(monkeypatch):
    saved: list[dict] = []
    monkeypatch.setattr(
        exchange.store,
        "program_get",
        lambda pid, select="id,guide": (
            {"id": pid, "name": "청년 월세 지원", "slug": "youth-rent", "guide": {}}
            if isinstance(select, str) and "guide" in select
            else {"id": pid, "guide": {}}
        ),
    )
    monkeypatch.setattr(exchange.store, "programs_update", lambda pid, fields: saved.append(fields))
    monkeypatch.setattr(
        pipeline,
        "sync_community_summary",
        lambda pid, guide, name=None, slug=None: {"action": "created"},
    )

    out = exchange._apply_guides([{"program_id": "p1", "name": "청년 월세 지원", "guide": GUIDE}], dry_run=False)
    assert out["applied"][0]["community_summary"] == "created"
    assert saved and saved[0]["guide"]
