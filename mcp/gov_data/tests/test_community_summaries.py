"""해설의 후기·팁 → 후기 게시판 글 (026).

지키려는 것
  1) 해설에 **이미 우리 말로 적어 둔** 후기·팁만 쓴다 (원문 복붙 금지)
  2) 글은 사람이 쓴 후기처럼 읽힌다 — 출처(네이버·블로그·카페)·원작성자·날짜·"요약" 문구가 없다
  3) 글쓴이는 늘 '익명(evan)' — 옛 라벨('익명(웹 후기 요약)')로 들어간 글도 다시 쓰면서 라벨을 바꾼다
  4) 사업별 한 건 — 있으면 고치고, 해설에서 후기가 빠지면 지우지 않고 숨긴다
  5) 026 마이그레이션 전 DB(칸 없음)에서도 해설 저장·가공은 그대로 끝난다(건너뜀만 남긴다)
  6) 백필(seed)은 없는 글을 만들고 **옛 기준으로 들어간 글도 새 기준으로 고친다**
  7) apply-refined 반영 결과에도 글 처리 결과가 남는다
"""

from __future__ import annotations

from gov_data.core import exchange, pipeline, store

GUIDE = {
    "quick": {"who": "만 19~34세 청년", "amount": "월 최대 20만 원", "when": "상시"},
    "reviews": [
        {
            "summary": "온라인으로 신청하고 3주 만에 들어왔어요. 통장 사본은 미리 떼어 뒀어요.",
            "site": "네이버 블로그",
            "url": "https://b.com/1",
            "date": "2026-09",
        },
        {
            "summary": "주민센터에 직접 가는 게 더 빨랐어. 접수하고 일주일 만에 입금됨.",
            "site": "티스토리",
            "url": "https://b.com/2",
            "date": "2026-10",
        },
    ],
    "tips": [{"text": "신청은 분기 첫 달에 몰리니 초순에 넣는 게 좋아요.", "url": "https://b.com/1"}],
    "site_tips": [{"text": "현금영수증을 꼭 챙기세요."}],
    "reviews_checked": "2026-11-01",
}

# 글에 남으면 안 되는 말 (출처·요약 티)
SOURCE_WORDS = ("네이버", "블로그", "카페", "티스토리", "브런치", "커뮤니티", "요약", "원문", "출처", "b.com")


class FakeCommunity:
    """community_posts 글 관련 store 함수만 — 실제 store 와 같은 규칙(고칠 때 라벨도 맞춘다)으로 답한다."""

    def __init__(self, existing: dict[str, dict] | None = None):
        self.rows = existing or {}  # program_id → {id,title,content,is_hidden,author_label}
        self.saved: list[dict] = []

    def get(self, program_id):
        return self.rows.get(program_id)

    def all(self, limit=5000):
        return dict(self.rows)

    def save(self, program_id, *, title, content, program_name=None, program_slug=None, hide=False):
        self.saved.append(
            {
                "program_id": program_id,
                "title": title,
                "content": content,
                "name": program_name,
                "hide": hide,
                "author_label": store.SUMMARY_AUTHOR,
            }
        )
        current = self.rows.get(program_id)
        if hide:
            if current and current.get("is_hidden"):
                return "unchanged"
            if current:
                current["is_hidden"] = True
            return "hidden"
        if current:
            same = (
                current.get("author_label") == store.SUMMARY_AUTHOR
                and current.get("title") == title
                and current.get("content") == content
                and not current.get("is_hidden")
            )
            if same:
                return "unchanged"
            current.update(
                {"title": title, "content": content, "is_hidden": False, "author_label": store.SUMMARY_AUTHOR}
            )
            return "updated"
        self.rows[program_id] = {
            "id": f"post-{program_id}",
            "title": title,
            "content": content,
            "is_hidden": False,
            "author_label": store.SUMMARY_AUTHOR,
        }
        return "created"


def _install(monkeypatch, fake: FakeCommunity):
    monkeypatch.setattr(pipeline.store, "community_summary_get", fake.get)
    monkeypatch.setattr(pipeline.store, "community_summary_save", fake.save)
    monkeypatch.setattr(pipeline.store, "community_summary_all", fake.all)


# ── 글 만들기 ───────────────────────────────────────────────
def test_author_label_is_anonymous_nickname():
    assert store.SUMMARY_AUTHOR == "익명(evan)"


FIRST = "온라인으로 신청하고 3주 만에 들어왔어요."
SECOND = "주민센터에 직접 가는 게 더 빨랐어."


def _body(name: str) -> str:
    built = pipeline.community_summary_text(GUIDE, name)
    assert built is not None
    return built[1]


def test_summary_text_reads_like_a_person_review():
    title, body = pipeline.community_summary_text(GUIDE, "청년 월세 지원")
    # 제목은 사업 이름으로 시작하고, 틀에 박힌 한 가지 모양이 아니라 여러 모양 중 하나다 (7항)
    assert title.startswith("청년 월세 지원")
    assert title in {t.format(name="청년 월세 지원") for t in pipeline.SUMMARY_TITLES}
    # 출처·요약 티가 소는 말은 제목·본문 어디에도 없다
    for word in SOURCE_WORDS:
        assert word not in title and word not in body
    assert "[" not in body and "정리했어요. 원문" not in body
    assert len(body) <= pipeline.SUMMARY_MAX_CHARS


def test_summary_text_keeps_one_person():
    """한 글 = 한 사람 — 후기 두 건을 이어 붙이지 않는다 (2026-11-30 사용자 지적)."""
    seen = set()
    for i in range(1, 12):
        body = _body(f"청년 월세 지원 {i}")
        has_first, has_second = FIRST in body, SECOND in body
        assert has_first != has_second, body  # 둘 중 하나만
        seen.add("first" if has_first else "second")
    assert seen == {"first", "second"}  # 사업마다 다른 사람의 글이 쓰인다


def test_summary_text_has_no_invented_lead_or_ending():
    """도입·마무리 문장을 지어 붙이지 않는다 — 원문에 없는 경험을 만들어 내면 기자가 된다."""
    for i in range(1, 12):
        body = _body(f"청년 월세 지원 {i}")
        for phrase in ("혼자 알아봤", "결론부터 말하면", "검색해도", "반나절", "사람마다 형편이", "참고하세요"):
            assert phrase not in body


def test_summary_text_takes_tips_only_from_the_same_person():
    """팁도 그 후기 주소에 붙은 것만 — 다른 사람의 팁을 섞지 않는다."""
    body1 = _body("청년 월세 지원 4")
    body2 = _body("청년 월세 지원 5")
    both = body1 + "\n" + body2
    # 적어도 한 글은 후기 1(팁이 붙은 사람)의 문장이라 팁이 함께 실린다
    assert "신청은 분기 첫 달에 몰리니 초순에 넣는 게 좋아요." in both
    for body in (body1, body2):
        if SECOND in body:
            assert "신청은 분기 첫 달에 몰리니 초순에 넣는 게 좋아요." not in body
        # 공식 안내(site_tips)는 후기가 없을 때만 쓴다
        assert "현금영수증을 꼭 챙기세요." not in body


def test_summary_text_is_stable_for_same_program():
    first = pipeline.community_summary_text(GUIDE, "청년 월세 지원")
    second = pipeline.community_summary_text(GUIDE, "청년 월세 지원")
    assert first == second  # 멱등 — 다시 돌려도 같은 글이면 고치지 않는다


def test_summary_text_is_none_without_reviews_or_tips():
    assert pipeline.community_summary_text(None, "사업") is None
    assert pipeline.community_summary_text({"quick": {"who": "청년"}}, "사업") is None
    assert pipeline.community_summary_text({"reviews": [{"summary": "  "}]}, "사업") is None


def test_summary_text_drops_lines_that_name_the_source():
    guide = {
        "reviews": [
            {"summary": "주민센터에서 신청했는데 3주 걸렸다고 합니다.", "site": "티스토리"},
        ],
        "tips": [{"text": "블로그 후기 요약을 보면 서류가 두 개예요."}],
    }
    title, body = pipeline.community_summary_text(guide, "청년 월세 지원")
    for word in SOURCE_WORDS:
        assert word not in title and word not in body
    assert "주민센터에서 신청했는데 3주 걸렸어요." in body  # 전언 꼬리를 떼고 본인 말로


def test_summary_text_truncates_long_guides():
    guide = {"reviews": [{"summary": f"{c * 300}요."} for c in "가나다"]}
    _, body = pipeline.community_summary_text(guide, "사업")
    assert len(body) <= pipeline.SUMMARY_MAX_CHARS + 1
    guide = {"reviews": [{"summary": "가" * 3000 + "요.", "url": "https://b.com/1"}]}
    _, body = pipeline.community_summary_text(guide, "사업")
    assert len(body) <= pipeline.SUMMARY_MAX_CHARS + 1
    assert body.endswith("…")


def test_summary_text_varies_between_programs():
    """사업마다 글의 모양·제목이 달라야 한다 — 같은 틀로 읽히면 안 된다(2026-11-26 지적)."""
    names = ["청년 월세 지원", "기초연금", "구직급여", "아동수당", "내집마련 디딤돌 대출", "생계급여", "주거급여"]
    built = [pipeline.community_summary_text(GUIDE, n) for n in names]
    assert len({t.split(" ", 1)[1] for t, _ in built}) > 2  # 제목 꼬리가 한 가지로 고정되지 않는다
    # 본문도 후기 한 건을 그대로 싣는다 — 문장을 새로 짜 맞추지 않는다
    bodies = [b for _, b in built]
    for body in bodies:
        assert body in (
            "온라인으로 신청하고 3주 만에 들어왔어요. 통장 사본은 미리 떼어 뒀어요.\n\n신청은 분기 첫 달에 몰리니 초순에 넣는 게 좋아요.",
            "온라인으로 신청하고 3주 만에 들어왔어요. 통장 사본은 미리 떼어 뒀어요.",
            "주민센터에 직접 가는 게 더 빨랐어. 접수하고 일주일 만에 입금됨.",
        )


# ── 저장(동기화) ────────────────────────────────────────────
def test_sync_creates_then_updates(monkeypatch):
    fake = FakeCommunity()
    _install(monkeypatch, fake)

    out = pipeline.sync_community_summary("p1", GUIDE, "청년 월세 지원", "youth-rent")
    assert out["action"] == "created"
    assert fake.saved[0]["name"] == "청년 월세 지원"
    assert fake.rows["p1"]["author_label"] == "익명(evan)"

    fake.rows["p1"].update({"title": "옛 제목", "content": "옛 본문"})
    out = pipeline.sync_community_summary("p1", GUIDE, "청년 월세 지원", "youth-rent")
    assert out["action"] == "updated"


def test_sync_moves_old_summary_label_to_evan(monkeypatch):
    fake = FakeCommunity(
        existing={
            "p1": {
                "id": "post-1",
                "title": "청년 월세 지원 실제 신청 후기·꿀팁 요약",
                "content": "[블로그·커뮤니티 후기]\n· 온라인 신청 후 …",
                "is_hidden": False,
                "author_label": "익명(웹 후기 요약)",
            }
        }
    )
    _install(monkeypatch, fake)
    out = pipeline.sync_community_summary("p1", GUIDE, "청년 월세 지원", "youth-rent")
    assert out["action"] == "updated"
    assert fake.rows["p1"]["author_label"] == "익명(evan)"
    assert "요약" not in fake.rows["p1"]["title"] and "요약" not in fake.rows["p1"]["content"]


def test_sync_leaves_current_post_alone(monkeypatch):
    fake = FakeCommunity()
    _install(monkeypatch, fake)
    pipeline.sync_community_summary("p1", GUIDE, "청년 월세 지원")
    out = pipeline.sync_community_summary("p1", GUIDE, "청년 월세 지원")
    assert out["action"] == "unchanged"


def test_sync_hides_when_reviews_disappear(monkeypatch):
    fake = FakeCommunity(existing={"p1": {"id": "post-1", "title": "t", "content": "c"}})
    _install(monkeypatch, fake)
    out = pipeline.sync_community_summary("p1", {"quick": {"who": "청년"}}, "사업")
    assert out["action"] == "hidden" and fake.saved[0]["hide"] is True


def test_sync_skips_without_migration(monkeypatch):
    def boom(*a, **k):
        raise runtime_error()

    _install(monkeypatch, FakeCommunity())
    monkeypatch.setattr(pipeline.store, "community_summary_save", boom)
    out = pipeline.sync_community_summary("p1", GUIDE, "사업")
    assert "026_community_source_type.sql" in out["skipped"]


def runtime_error():
    return RuntimeError("Supabase 400: PGRST204 column source_type does not exist")


# ── 백필 ────────────────────────────────────────────────────
def test_seed_fills_programs_without_post_and_rewrites_old_ones(monkeypatch):
    """옛 라벨·옛 문체로 들어간 23건 + 아직 없는 5건을 한 번에 맞춘다(총 28건)."""
    old_title = "청년 월세 지원 실제 신청 후기·꿀팁 요약"
    fake = FakeCommunity(
        existing={
            "old": {
                "id": "post-old",
                "title": old_title,
                "content": "[블로그·커뮤니티 후기]\n· 온라인 신청 후 3주 만에 입금됐다는 후기예요. (네이버 블로그 2026-09)",
                "is_hidden": False,
                "author_label": "익명(웹 후기 요약)",
            },
            "done": {
                "id": "post-done",
                "title": "이미 새 기준",
                "content": "이미 새 기준",
                "is_hidden": False,
                "author_label": "익명(evan)",
            },
        }
    )
    _install(monkeypatch, fake)
    rows = [
        {"id": "old", "name": "옛 글", "slug": "old-slug", "guide": GUIDE},
        {"id": "done", "name": "이미 맞는 글", "slug": "done-slug", "guide": {"tips": [{"text": "이미 새 기준"}]}},
        {"id": "new", "name": "새 글", "slug": "new-slug", "guide": GUIDE},
        {"id": "empty", "name": "후기 없는 글", "guide": {"quick": {"who": "청년"}}},
    ]
    monkeypatch.setattr(pipeline.store, "programs_with_guide", lambda limit, category=None: rows)

    out = pipeline.community_summary_seed(limit=10)
    assert out["count"] == 2 and out["updated"] == 1 and out["created"] == 1
    assert {i["program_id"] for i in out["items"]} == {"old", "new"}
    assert fake.rows["old"]["author_label"] == "익명(evan)"
    assert "요약" not in fake.rows["old"]["title"]
    assert fake.rows["new"]["author_label"] == "익명(evan)"


def test_seed_keeps_program_whose_post_already_matches(monkeypatch):
    fake = FakeCommunity()
    _install(monkeypatch, fake)
    monkeypatch.setattr(
        pipeline.store,
        "programs_with_guide",
        lambda limit, category=None: [{"id": "new", "name": "새 글", "guide": GUIDE}],
    )
    pipeline.community_summary_seed(limit=5)
    out = pipeline.community_summary_seed(limit=5)
    assert out["count"] == 0 and out["already_ok"] == 1
    assert len(fake.saved) == 1  # 두 번째 실행은 아무것도 쓰지 않는다


def test_seed_dry_run_writes_nothing(monkeypatch):
    fake = FakeCommunity()
    _install(monkeypatch, fake)
    monkeypatch.setattr(
        pipeline.store,
        "programs_with_guide",
        lambda limit, category=None: [{"id": "new", "name": "새 글", "guide": GUIDE}],
    )
    out = pipeline.community_summary_seed(limit=5, dry_run=True)
    assert out["count"] == 1 and out["items"][0]["chars"] > 0 and out["items"][0]["mode"] == "create"
    assert fake.saved == []


def test_seed_reports_missing_migration(monkeypatch):
    def boom(limit=5000):
        raise RuntimeError("Supabase 400: PGRST204 column source_type does not exist")

    _install(monkeypatch, FakeCommunity())
    monkeypatch.setattr(pipeline.store, "community_summary_all", boom)
    out = pipeline.community_summary_seed(limit=5)
    assert out["count"] == 0 and "026_community_source_type.sql" in out["error"]


# ── guide_save 가 함께 채운다 ────────────────────────────────
def test_guide_save_syncs_summary(monkeypatch):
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
    assert out["community_summaries"][0]["action"] == "created"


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
