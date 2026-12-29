"""본문 후퇴 가드 — 원문 상세 칸이 줄어든 갱신에서 기존 글을 더 짧은 글로 덮지 않는다.

2026-12-04 실제 사례: '사회적 배려대상자 도시가스요금 경감'의 원문 신청 방법이 `방문신청` 한 줄로 줄었다.
그대로 반영하면 정부24·복지로 온라인 신청 안내가 사라진다 — 그날은 손으로 막았고, 이제 반영 단계가 막는다.

가드는 길이만 본다: 기존 값이 40자 이상인데 새 값이 그 60% 미만이면 기존 값을 남긴다.
원문이 정말 짧아진 것을 반영해야 하면 2차 가공이 refined 에 `allow_shorter: true` 를 달아 보낸다.
"""

from __future__ import annotations

from gov_data.core import pipeline, store

LONG_APPLY = (
    "1. 정부24(www.gov24.go.kr)에서 '사회적 배려대상자 도시가스요금 경감'을 검색해 신청하거나, "
    "2. 가까운 도시가스 회사 지점에 방문해 신청서를 내면 돼요. 복지로에서도 신청할 수 있어요."
)
LONG_HTML = "<p>" + ("본문 문장이 길게 이어집니다. " * 40) + '</p><a href="https://example.go.kr">원문</a>'


def _row(**refined) -> dict:
    base = {
        "summary": "가스요금을 깎아 줘요",
        "target": "기초생활수급자, 차상위계층, 소년소녀가장 등 사회적 배려대상자라면 받을 수 있어요.",
        "amount": "월 사용량 기준으로 요금을 감면해요",
        "apply_method": LONG_APPLY,
        "deadline": "상시",
        "content_html": LONG_HTML,
    }
    base.update(refined)
    return {
        "source": "gov24",
        "source_id": "9",
        "normalized": {
            "source": "gov24",
            "source_id": "9",
            "name": "사회적 배려대상자 도시가스요금 경감",
            "region": "전국",
        },
        "refined": base,
        "raw": {},
    }


def _old(**kw) -> dict:
    """지금 사이트에 실린 글 — 길이가 긴 본문이 이미 있다."""
    return {"id": "p9", "status": "published", "summary": kw.get("summary", "가스요금을 깎아 줘요"), **kw}


# ── 순수 함수 ────────────────────────────────────────────────
def test_guard_keeps_longer_fields():
    row = {"apply_method": "방문신청", "content_html": "<p>짧다</p>"}
    old = {"apply_method": LONG_APPLY, "content_html": LONG_HTML}
    kept = pipeline.guard_regressions(row, old)
    assert kept == ["apply_method", "content_html"]
    assert row["apply_method"] == LONG_APPLY and row["content_html"] == LONG_HTML


def test_guard_ignores_short_old_values():
    """기존 값이 짧으면(금액·한 줄짜리) 짧아졌다고 보지 않는다 — '월 20만 원' → '월 10만 원'은 정상 갱신."""
    row = {"amount": "월 10만 원", "apply_method": "방문"}
    old = {"amount": "월 20만 원", "apply_method": "방문"}
    assert pipeline.guard_regressions(row, old) == []
    assert row["amount"] == "월 10만 원"


def test_guard_allows_small_shortening():
    """조금 줄어드는 것(60% 이상)은 정상 편집이다."""
    row = {"target": "가" * 70}
    old = {"target": "가" * 100}
    assert pipeline.guard_regressions(row, old) == []
    assert row["target"] == "가" * 70


def test_guard_skips_missing_fields():
    """기존 글에 그 칸이 없으면 비교하지 않는다 (022 이전 DB·옛 글)."""
    row = {"apply_method": "방문"}
    assert pipeline.guard_regressions(row, {"id": "p1"}) == []
    assert row["apply_method"] == "방문"


def test_guard_does_not_block_shorter_official_amount():
    """2026-12-29 목포시 전입축하금 — 원문 혜택이 더 짧은 공식 문구로 바뀐 amount 는 옛 값으로 되돌리지 않는다.

    기존 48자('목포사랑상품권, 종량제봉투 20L 10매, 전입기념품(바인더 또는 에코백)을 줘요.'),
    새 25자('목포사랑상품권 등 전입환영 기념품을 줘요.') — 25 < 48×0.6 이라 예전에는 가드에 걸렸다.
    """
    old_amount = "- 목포사랑상품권, 종량제봉투 20L 10매, 전입기념품(바인더 또는 에코백)을 줘요."
    new_amount = "- 목포사랑상품권 등 전입환영 기념품을 줘요."
    row = {"amount": new_amount}
    old = {"amount": old_amount}
    assert pipeline.guard_regressions(row, old) == []
    assert row["amount"] == new_amount


def test_publish_adopts_shorter_official_amount(monkeypatch):
    """목포시 전입축하금 케이스 — amount 는 새 공식 문구로 저장되고, 긴 본문 칸 가드는 그대로 동작한다."""
    saved: dict = {}
    old_amount = "- 목포사랑상품권, 종량제봉투 20L 10매, 전입기념품(바인더 또는 에코백)을 줘요."
    new_amount = "- 목포사랑상품권 등 전입환영 기념품을 줘요."
    old = {"id": "p9", "status": "published", "amount": old_amount, "apply_method": LONG_APPLY, "content_html": LONG_HTML}
    _patch_publish(monkeypatch, old, saved)

    out = pipeline._publish_rows([_row(amount=new_amount, apply_method="방문신청", content_html="<p>짧다</p>")], dry_run=False)

    assert saved["amount"] == new_amount
    assert saved["apply_method"] == LONG_APPLY  # 본문 칸 가드는 유지
    assert out["regression_guarded"][0]["kept"] == ["apply_method", "content_html"]


# ── 발행 단계 ────────────────────────────────────────────────
def _patch_publish(monkeypatch, old: dict, saved: dict) -> None:
    monkeypatch.setattr(pipeline, "load_sources", lambda: {})
    monkeypatch.setattr(pipeline, "_rules_version", lambda: None)
    monkeypatch.setattr(store, "programs_existing", lambda src, ids: {"9": old})
    monkeypatch.setattr(store, "programs_region_scan", lambda *a, **kw: [])  # 중복 가드가 DB 를 읽지 않게
    monkeypatch.setattr(store, "programs_update", lambda pid, fields: saved.update(fields))
    monkeypatch.setattr(store, "staging_patch", lambda *a, **kw: None)
    monkeypatch.setattr(store, "detail_columns_missing", lambda: False)
    monkeypatch.setattr(store, "needs_check_column_missing", lambda: False)


def test_publish_keeps_previous_body_when_source_shrinks(monkeypatch):
    """원문이 얇아진 갱신 — 저장되는 신청 방법·본문은 기존 글 그대로다 (후퇴 방지)."""
    saved: dict = {}
    old = {"id": "p9", "status": "published", "apply_method": LONG_APPLY, "content_html": LONG_HTML}
    _patch_publish(monkeypatch, old, saved)

    out = pipeline._publish_rows([_row(apply_method="방문신청", content_html="<p>짧다</p>")], dry_run=False)

    assert saved["apply_method"] == LONG_APPLY
    assert saved["content_html"] == LONG_HTML
    assert out["counts"]["regression_guarded"] == 1
    assert out["regression_guarded"][0]["kept"] == ["apply_method", "content_html"]
    assert out["counts"]["updated"] == 1  # 나머지 칸은 새 값으로 갱신된다


def test_publish_can_allow_shorter_on_purpose(monkeypatch):
    """원문이 정말 짧아진 것을 반영하려면 allow_shorter: true — 가드를 풀고 새 값을 쓴다."""
    saved: dict = {}
    old = {"id": "p9", "status": "published", "apply_method": LONG_APPLY, "content_html": LONG_HTML}
    _patch_publish(monkeypatch, old, saved)

    row = _row(apply_method="방문신청", content_html="<p>짧다</p>", allow_shorter=True)
    out = pipeline._publish_rows([row], dry_run=False)

    assert saved["apply_method"] == "방문신청"
    assert out["counts"].get("regression_guarded", 0) == 0


def test_publish_keeps_normal_update(monkeypatch):
    """짧아지지 않은 갱신은 그대로 반영된다 (가드가 정상 갱신을 막지 않는다)."""
    saved: dict = {}
    _patch_publish(monkeypatch, {"id": "p9", "status": "published"}, saved)
    row = _row(apply_method=LONG_APPLY + " 신청서는 읍면동에 있어요.")
    out = pipeline._publish_rows([row], dry_run=False)
    assert saved["apply_method"].endswith("신청서는 읍면동에 있어요.")
    assert out["counts"].get("regression_guarded", 0) == 0


def test_allow_shorter_survives_validation():
    """2차 가공이 보낸 allow_shorter 가 반영 단계까지 살아 있어야 가드를 풀 수 있다."""
    refined, err = pipeline.validate_refined_item(
        {
            "source": "gov24",
            "source_id": "1",
            "summary": "요약",
            "target": "대상",
            "amount": "월 10만 원",
            "apply_method": "방문",
            "deadline": "상시",
            "content_html": '<p>본문</p><a href="https://example.go.kr">원문</a>',
            "allow_shorter": True,
        },
        None,
    )
    assert err is None
    assert refined["allow_shorter"] is True
