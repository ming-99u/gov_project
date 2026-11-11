"""2026-11-11 실제 실행 검증에서 찾은 문제들."""

from gov_data.core import pipeline, store


def test_same_content_ignores_source_touch_date_and_views():
    old = {
        "name": "사업",
        "benefit_raw": "월 10만원",
        "source_updated_at": "2026-11-01",
        "extra": {"views": 1, "laws": ["조례"]},
    }
    new = {**old, "source_updated_at": "2026-11-05", "extra": {"views": 99, "laws": ["조례"]}}
    assert pipeline._same_content(old, new)  # 출처가 수정일만 올린 것 — 갱신 대기로 돌리지 않는다
    assert not pipeline._same_content(old, {**new, "benefit_raw": "월 20만원"})


def test_guide_patch_merges_into_the_live_guide(monkeypatch):
    saved = {}
    live = {"faq": [{"q": "얼마를 받아요?", "a": "월 10만원이에요."}], "mistakes": ["기한이 지나면 받지 못해요."]}
    monkeypatch.setattr(store, "program_guide", lambda pid: live)
    monkeypatch.setattr(store, "programs_update", lambda pid, f: saved.update(f))
    out = pipeline.guide_save([{"id": "p1", "guide_patch": {"reviews_checked": "2026-11-11", "mistakes": None}}])
    assert out["saved"] == 1
    assert saved["guide"]["faq"] == live["faq"]  # 보내지 않은 칸은 그대로
    assert saved["guide"]["reviews_checked"] == "2026-11-11"
    assert "mistakes" not in saved["guide"]  # null 로 보낸 칸은 지운다
