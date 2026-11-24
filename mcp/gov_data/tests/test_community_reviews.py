"""회원 후기 선순환 — 사이트에 쌓인 후기가 해설 갱신 대기열로 다시 올라오는지 (네트워크 없이).

지키려는 것
  1) 마지막 반영일(guide.community_reviews_checked) 뒤에 새 후기가 있는 글만 대기열에 온다
  2) 대기열 항목에는 회원이 남긴 결과·소요기간·서류·본문(site_reviews)이 함께 실린다 — 작성자 정보는 안 실린다
  3) 025 마이그레이션 전 DB(표 없음)에서도 터지지 않고 빈 목록 + 이유를 돌려준다
  4) 해설 규격이 site_tips·community_reviews_checked 를 받아 준다
  5) export-pending 의 guides[] 는 회원 후기 이유를 먼저 싣고, 다른 이유로 걸린 글에도 회원 후기를 붙여 보낸다
"""

from __future__ import annotations

from gov_data.core import exchange, pipeline


def _post(pid: str, created: str = "2026-11-20T10:00:00+00:00", updated: str | None = None, **kw) -> dict:
    return {
        "id": f"post-{pid}-{created}",
        "program_id": pid,
        "program_name": "청년 월세 지원",
        "title": "신청 후기",
        "content": "온라인으로 신청했고 3주 만에 입금됐어요. 등본은 미리 떼어 두세요.",
        "tip_outcome": "승인",
        "tip_duration": "3주",
        "tip_docs": "등본",
        "created_at": created,
        "updated_at": updated or created,
        **kw,
    }


def _program(pid: str, **kw) -> dict:
    row = {
        "id": pid,
        "name": f"사업 {pid}",
        "category": "주거",
        "region": "서울",
        "district": None,
        "source": "gov24",
        "source_id": pid,
        "status": "published",
        "guide": {},
    }
    row.update(kw)
    return row


# ── 대기열 고르기 ───────────────────────────────────────────
def test_community_review_next_picks_only_programs_with_new_reviews(monkeypatch):
    posts = [_post("A"), _post("B", created="2026-11-01T00:00:00+00:00")]
    monkeypatch.setattr(pipeline.store, "community_reviews_recent", lambda limit=300: posts)
    monkeypatch.setattr(
        pipeline.store,
        "programs_guides",
        lambda ids: {
            "A": _program("A", guide={"community_reviews_checked": "2026-11-01"}),
            "B": _program("B", guide={"community_reviews_checked": "2026-11-01"}),
        },
    )
    monkeypatch.setattr(pipeline.store, "staging_normalized", lambda src, ids: {})

    out = pipeline.community_review_next(5)
    assert out["count"] == 1
    item = out["items"][0]
    assert item["id"] == "A"  # B 는 11-01 에 이미 반영 — 새 후기가 없다
    assert item["community_reviews"] == {"total": 1, "newest": "2026-11-20", "last_synced": "2026-11-01"}
    review = item["site_reviews"][0]
    assert review["outcome"] == "승인" and review["duration"] == "3주" and review["docs"] == "등본"
    assert review["date"] == "2026-11-20"
    assert "등본은 미리" in review["body"]
    assert "member_id" not in review and "author_label" not in review  # 개인정보는 넘기지 않는다
    assert item["guide"]["community_reviews_checked"] == "2026-11-01"  # 이어 쓸 지금 해설


def test_community_review_next_skips_up_to_date_and_unpublished(monkeypatch):
    posts = [_post("A", created="2026-11-10T00:00:00+00:00"), _post("B")]
    monkeypatch.setattr(pipeline.store, "community_reviews_recent", lambda limit=300: posts)
    monkeypatch.setattr(
        pipeline.store,
        "programs_guides",
        lambda ids: {
            "A": _program("A", guide={"community_reviews_checked": "2026-11-10"}),  # 같은 날까지 반영됨
            "B": _program("B", status="expired"),  # 내려간 글 — 반영할 화면이 없다
        },
    )
    monkeypatch.setattr(pipeline.store, "staging_normalized", lambda src, ids: {})
    assert pipeline.community_review_next(5) == {"count": 0, "items": []}


def test_community_review_next_reports_missing_table(monkeypatch):
    def boom(limit=300):
        raise RuntimeError("Supabase 404: relation community_posts does not exist")

    monkeypatch.setattr(pipeline.store, "community_reviews_recent", boom)
    out = pipeline.community_review_next(3)
    assert out["count"] == 0 and out["items"] == []
    assert "025" in out["error"]  # 사람이 마이그레이션을 알 수 있게


def test_community_review_next_newest_first(monkeypatch):
    posts = [_post("old", created="2026-11-02T00:00:00+00:00"), _post("new", created="2026-11-21T00:00:00+00:00")]
    monkeypatch.setattr(pipeline.store, "community_reviews_recent", lambda limit=300: posts)
    monkeypatch.setattr(pipeline.store, "programs_guides", lambda ids: {pid: _program(pid) for pid in ids})
    monkeypatch.setattr(pipeline.store, "staging_normalized", lambda src, ids: {})
    assert [it["id"] for it in pipeline.community_review_next(5)["items"]] == ["new", "old"]


# ── 해설 규격 ───────────────────────────────────────────────
def test_site_tips_and_community_reviews_checked_pass_validation():
    g, errs = pipeline.clean_guide(
        {
            "site_tips": ["현금영수증을 꼭 챙기세요", {"text": "신청부터 입금까지 3주 걸렸어요"}],
            "community_reviews_checked": "2026-11-20",
        }
    )
    assert errs == []
    assert [t["text"] for t in g["site_tips"]] == ["현금영수증을 꼭 챙기세요", "신청부터 입금까지 3주 걸렸어요"]
    assert g["community_reviews_checked"] == "2026-11-20"


def test_site_tips_limit_and_checked_date_format():
    _, errs = pipeline.clean_guide({"site_tips": [f"팁 {i}" for i in range(5)]})
    assert any("site_tips" in e for e in errs)
    _, errs = pipeline.clean_guide({"community_reviews_checked": "2026/11/20"})
    assert any("community_reviews_checked" in e for e in errs)


def test_guide_patch_keeps_site_tips_and_checked(monkeypatch):
    """guide_save 는 지금 guide 에 patch 를 합쳐 저장한다 — 회원 후기 반영분이 사라지지 않는다."""
    written: list[dict] = []
    monkeypatch.setattr(
        pipeline.store,
        "program_guide",
        lambda pid: {"quick": {"who": "만 19~34세", "amount": "월 20만 원", "when": "상시"}},
    )
    monkeypatch.setattr(pipeline.store, "programs_update", lambda pid, fields: written.append(fields))
    monkeypatch.setattr(pipeline.store, "detail_columns_missing", lambda: False)

    out = pipeline.guide_save(
        [
            {
                "id": "A",
                "guide_patch": {
                    "site_tips": ["등본은 미리 떼어 두세요"],
                    "community_reviews_checked": "2026-11-20",
                    "reviews": None,  # 지우는 칸
                },
            }
        ]
    )
    assert out["saved"] == 1 and not out["errors"]
    guide = written[0]["guide"]
    assert guide["quick"]["who"] == "만 19~34세"
    assert guide["site_tips"][0]["text"] == "등본은 미리 떼어 두세요"
    assert guide["community_reviews_checked"] == "2026-11-20"
    assert "reviews" not in guide


# ── export-pending 의 guides[] ───────────────────────────────
def test_guide_items_put_community_reviews_first_and_merge_reasons(monkeypatch):
    community_item = {
        "id": "A",
        "name": "사업 A",
        "guide": {"quick": {"who": "청년"}},
        "site_reviews": [{"body": "3주 걸렸어요", "outcome": "승인"}],
        "community_reviews": {"total": 1, "newest": "2026-11-20", "last_synced": None},
    }
    monkeypatch.setattr(pipeline, "community_review_next", lambda limit: {"count": 1, "items": [community_item]})
    # 같은 글이 '해설 없음' 으로도 걸린다 — 한 번만 실리고 이유만 늘어난다
    monkeypatch.setattr(
        pipeline,
        "guide_next",
        lambda limit, category=None, refresh=False: {"items": [{"id": "A", "name": "사업 A", "guide": None}]}
        if not refresh
        else {"items": []},
    )
    monkeypatch.setattr(pipeline, "guide_detail_next", lambda limit, category=None: {"items": []})

    items = exchange._guide_items(3)
    assert len(items) == 1
    entry = items[0]
    assert entry["reason"] == "community_reviews" and entry["reasons"] == ["community_reviews", "missing_guide"]
    assert entry["site_reviews"][0]["body"] == "3주 걸렸어요"
    assert entry["community_reviews"]["newest"] == "2026-11-20"
    assert entry["guide_hash"]  # 이어 쓸 지금 해설의 지문


def test_guide_items_attach_site_reviews_to_other_reasons(monkeypatch):
    monkeypatch.setattr(pipeline, "community_review_next", lambda limit: {"count": 0, "items": []})
    monkeypatch.setattr(
        pipeline,
        "guide_next",
        lambda limit, category=None, refresh=False: {"items": []}
        if not refresh
        else {"items": [{"id": "B", "name": "사업 B", "guide": {"quick": {"who": "청년"}}}]},
    )
    monkeypatch.setattr(pipeline, "guide_detail_next", lambda limit, category=None: {"items": []})
    monkeypatch.setattr(
        pipeline, "community_reviews_by_program", lambda ids, per_program=5: {"B": [{"body": "막혔던 서류: 등본"}]}
    )

    items = exchange._guide_items(3)
    assert items[0]["reason"] == "stale_reviews"
    assert items[0]["site_reviews"][0]["body"] == "막혔던 서류: 등본"
    assert "community_reviews" not in items[0]["reasons"]  # 이유는 늘리지 않는다(후기만 얹는다)
