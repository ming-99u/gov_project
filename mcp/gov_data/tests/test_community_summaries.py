"""웹 후기 요약 → 후기 게시판 자동 채움 (026).

지키려는 것
  1) 해설에 **이미 요약된** 후기·팁만 게시판 글로 만든다 (원문 복붙·출처 없는 문장 금지)
  2) 사업별 한 건 — 있으면 고치고, 해설에서 후기가 빠지면 지우지 않고 숨긴다
  3) 026 마이그레이션 전 DB(칸 없음)에서도 해설 저장·가공은 그대로 끝난다(건너뜀만 남긴다)
  4) 백필(seed)은 요약이 있는 글만, 이미 요약이 있는 사업은 건너뛴다
  5) apply-refined 반영 결과에도 요약 글 처리 결과가 남는다
"""

from __future__ import annotations

from gov_data.core import exchange, pipeline

GUIDE = {
    "quick": {"who": "만 19~34세 청년", "amount": "월 최대 20만 원", "when": "상시"},
    "reviews": [
        {"summary": "온라인 신청 후 3주 만에 입금됐다는 후기예요.", "site": "네이버 블로그", "url": "https://b.com/1", "date": "2026-09"},
        {"summary": "주민센터 방문이 더 빨랐다는 후기예요.", "site": "티스토리", "url": "https://b.com/2", "date": "2026-10"},
    ],
    "tips": [{"text": "등본은 미리 떼어 두면 한 번에 끝나요.", "url": "https://b.com/1"}],
    "site_tips": [{"text": "현금영수증을 꼭 챙기세요."}],
    "reviews_checked": "2026-11-01",
}


class FakeCommunity:
    """community_posts 요약 글 관련 store 함수만."""

    def __init__(self, existing: dict[str, dict] | None = None):
        self.existing = existing or {}
        self.saved: list[dict] = []

    def get(self, program_id):
        return self.existing.get(program_id)

    def save(self, program_id, *, title, content, program_name=None, program_slug=None, hide=False):
        self.saved.append(
            {"program_id": program_id, "title": title, "content": content, "name": program_name, "hide": hide}
        )
        if hide:
            return "hidden"
        return "updated" if program_id in self.existing else "created"

    def program_ids(self, limit=5000):
        return set(self.existing)


def _install(monkeypatch, fake: FakeCommunity):
    monkeypatch.setattr(pipeline.store, "community_summary_get", fake.get)
    monkeypatch.setattr(pipeline.store, "community_summary_save", fake.save)
    monkeypatch.setattr(pipeline.store, "community_summary_program_ids", fake.program_ids)


# ── 글 만들기 ───────────────────────────────────────────────
def test_summary_text_uses_only_guide_summaries():
    title, body = pipeline.community_summary_text(GUIDE, "청년 월세 지원")
    assert title == "청년 월세 지원 실제 신청 후기·꿀팁 요약"
    assert "온라인 신청 후 3주 만에 입금됐다는 후기예요." in body
    assert "(네이버 블로그 2026-09)" in body  # 출처 표기
    assert "[실전 꿀팁]" in body and "등본은 미리 떼어 두면" in body
    assert "[이 사이트 회원 후기에서 확인한 점]" in body and "현금영수증" in body
    assert "원문을 그대로 옮긴 글이 아닙니다" in body  # 저작권 안전 안내
    assert len(body) <= pipeline.SUMMARY_MAX_CHARS


def test_summary_text_is_none_without_reviews_or_tips():
    assert pipeline.community_summary_text(None, "사업") is None
    assert pipeline.community_summary_text({"quick": {"who": "청년"}}, "사업") is None
    assert pipeline.community_summary_text({"reviews": [{"summary": "  "}]}, "사업") is None


def test_summary_text_truncates_long_guides():
    guide = {"tips": [{"text": "가" * 200} for _ in range(5)], "site_tips": [{"text": "나" * 200}] * 4}
    _, body = pipeline.community_summary_text(guide, "사업")
    assert len(body) <= pipeline.SUMMARY_MAX_CHARS + 1
    assert body.endswith("…")


# ── 저장(동기화) ────────────────────────────────────────────
def test_sync_creates_then_updates(monkeypatch):
    fake = FakeCommunity()
    _install(monkeypatch, fake)

    out = pipeline.sync_community_summary("p1", GUIDE, "청년 월세 지원", "youth-rent")
    assert out["action"] == "created"
    assert fake.saved[0]["name"] == "청년 월세 지원"

    fake.existing["p1"] = {"id": "post-1", "title": "옛 제목", "content": "옛 본문"}
    out = pipeline.sync_community_summary("p1", GUIDE, "청년 월세 지원", "youth-rent")
    assert out["action"] == "updated"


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
def test_seed_fills_only_programs_without_summary(monkeypatch):
    fake = FakeCommunity(existing={"done": {"id": "x", "title": "t", "content": "c"}})
    _install(monkeypatch, fake)
    rows = [
        {"id": "done", "name": "이미 채운 글", "guide": GUIDE},
        {"id": "new", "name": "새 글", "slug": "new-slug", "guide": GUIDE},
        {"id": "empty", "name": "후기 없는 글", "guide": {"quick": {"who": "청년"}}},
    ]
    monkeypatch.setattr(pipeline.store, "programs_with_guide", lambda limit, category=None: rows)

    out = pipeline.community_summary_seed(limit=10)
    assert out["count"] == 1
    assert out["items"][0]["program_id"] == "new"
    assert fake.saved and fake.saved[0]["program_id"] == "new"


def test_seed_dry_run_writes_nothing(monkeypatch):
    fake = FakeCommunity()
    _install(monkeypatch, fake)
    monkeypatch.setattr(
        pipeline.store, "programs_with_guide", lambda limit, category=None: [{"id": "new", "name": "새 글", "guide": GUIDE}]
    )
    out = pipeline.community_summary_seed(limit=5, dry_run=True)
    assert out["count"] == 1 and out["items"][0]["chars"] > 0
    assert fake.saved == []


def test_seed_reports_missing_migration(monkeypatch):
    def boom(limit=5000):
        raise RuntimeError("Supabase 400: PGRST204 column source_type does not exist")

    _install(monkeypatch, FakeCommunity())
    monkeypatch.setattr(pipeline.store, "community_summary_program_ids", boom)
    out = pipeline.community_summary_seed(limit=5)
    assert out["count"] == 0 and "026_community_source_type.sql" in out["error"]


# ── guide_save 가 함께 채운다 ────────────────────────────────
def test_guide_save_syncs_summary(monkeypatch):
    fake = FakeCommunity()
    _install(monkeypatch, fake)
    written: list[dict] = []
    monkeypatch.setattr(pipeline.store, "program_guide", lambda pid: None)
    monkeypatch.setattr(pipeline.store, "program_get", lambda pid, select="id,guide": {"id": pid, "name": "청년 월세 지원", "slug": "youth-rent"})
    monkeypatch.setattr(pipeline.store, "programs_update", lambda pid, fields: written.append(fields))
    monkeypatch.setattr(pipeline.store, "detail_columns_missing", lambda: False)

    out = pipeline.guide_save([{"id": "p1", "guide": GUIDE}])
    assert out["saved"] == 1
    assert out["community_summaries"][0]["action"] == "created"


# ── apply-refined(깃허브 액션) 도 같은 일을 한다 ──────────────
def test_apply_guides_reports_summary_action(monkeypatch):
    saved: list[dict] = []
    monkeypatch.setattr(
        exchange.store, "program_get", lambda pid, select="id,guide": {"id": pid, "name": "청년 월세 지원", "slug": "youth-rent", "guide": {}} if isinstance(select, str) and "guide" in select else {"id": pid, "guide": {}}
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
