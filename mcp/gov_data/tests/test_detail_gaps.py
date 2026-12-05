"""상세 보강 대기열 — 원문에 근거가 없는 칸은 요청하지 않는다 (2026-12-05).

지키려는 것
  1) year_changes 는 원문에 전년 값의 근거(작년 이전 연도 표기·전년·작년·종전·변경 전)가 있을 때만 요청한다
  2) 근거가 없으면 그 칸만 빼고 나머지 빈 칸(pitfalls 등)은 그대로 요청한다 — 글 자체를 빼지 않는다
  3) 그래도 다른 글로 자리를 채운다 (근거 없는 건이 몇 건 섞여도 limit 만큼 나온다)
"""

from __future__ import annotations

from datetime import date

from gov_data.core import pipeline

GUIDE = {"quick": {"who": "청년", "amount": "월 20만 원", "when": "상시"}}


def _install(monkeypatch, rows, originals):
    monkeypatch.setattr(pipeline.store, "programs_with_guide", lambda limit, category=None, order=None: rows)
    monkeypatch.setattr(pipeline.store, "staging_normalized", lambda source, ids: originals)
    monkeypatch.setattr(pipeline, "_attachment_text", lambda forms: {"text": "", "warnings": []})


def _row(pid: str, sid: str, name: str = "사업") -> dict:
    return {"id": pid, "name": name, "source": "gov24", "source_id": sid, "guide": GUIDE}


def test_year_change_evidence_needs_prior_year_or_previous_value():
    today = date(2026, 12, 5)
    assert pipeline.has_year_change_evidence("2026년 1월부터 월 10만 원", today) is False
    assert pipeline.has_year_change_evidence("2025년에는 월 8만 원이었는데 2026년부터 10만 원", today) is True
    assert pipeline.has_year_change_evidence("전년 대비 3% 인상", today) is True
    assert pipeline.has_year_change_evidence("", today) is False


def test_year_change_evidence_ignores_reference_year_words():
    """'전년도·기존' 은 비교가 아니라 **신청 기준 연도**를 말하는 말이다 (2026-12-06).

    근로·자녀장려금 원문의 "전년도 부부합산 총소득" 때문에 근거 있다고 넘겨, 전년 값이 없는 글이
    5일 넘게 detail_missing 으로 다시 올라왔다.
    """
    today = date(2026, 12, 6)
    reference = (
        "전년도 부부합산 연간 총소득이 기준 미만인 가구. 전년도 6월 1일 기준 재산 합계 2억 4,000만 원 미만."
        " 기존 가입자는 그대로 이용할 수 있습니다."
    )
    assert pipeline.has_year_change_evidence(reference, today) is False
    assert pipeline.has_year_change_evidence("2025년 귀속분 근로장려금 최대 330만 원", today) is False
    # 작년·종전처럼 **비교하는 말**이 있으면 그대로 근거다
    assert pipeline.has_year_change_evidence("지난해보다 5만 원 올랐어요", today) is True
    assert pipeline.has_year_change_evidence("종전 기준은 월 20만 원", today) is True
    assert pipeline.has_year_change_evidence("2025년 10,030원에서 2026년 10,320원으로 올랐어요", today) is True


def test_detail_gaps_skip_year_changes_without_evidence(monkeypatch):
    """국민내일배움카드처럼 상시 제도 — 원문에 전년 값이 없어 4일째 같은 요청이 올라오던 건."""
    _install(
        monkeypatch,
        [_row("p1", "1", "국민내일배움카드")],
        {"1": {"benefit_raw": "2026년 1월부터 월 10만 원을 지원합니다.", "target_raw": "청년"}},
    )
    out = pipeline.guide_detail_next(limit=5)
    assert out["count"] == 1
    missing = out["items"][0]["missing_details"]
    assert "year_changes" not in missing
    assert missing == ["pitfalls", "self_check_items", "checklist_docs"]  # 나머지 칸은 그대로


def test_detail_gaps_keep_year_changes_when_original_has_previous_value(monkeypatch):
    _install(
        monkeypatch,
        [_row("p2", "2", "최저임금")],
        {"2": {"benefit_raw": "2025년 시급 10,030원에서 2026년 10,320원으로 올랐어요."}},
    )
    out = pipeline.guide_detail_next(limit=5)
    assert "year_changes" in out["items"][0]["missing_details"]


def test_detail_gaps_fill_limit_with_other_posts(monkeypatch):
    """빈 칸이 year_changes 뿐인데 근거가 없어 빠지는 글은 다른 글로 채운다 (DETAIL_OVERFETCH)."""
    full = {
        **GUIDE,
        "pitfalls": [{"title": "함정", "detail": ""}],
        "self_check_items": [{"question": "청년인가요?"}, {"question": "무주택인가요?"}],
        "checklist_docs": ["신분증"],
    }
    rows = [
        {"id": "p1", "name": "상시 제도 1", "source": "gov24", "source_id": "1", "guide": full},
        {"id": "p2", "name": "상시 제도 2", "source": "gov24", "source_id": "2", "guide": full},
        _row("p3", "3", "일반 사업 3"),
        _row("p4", "4", "일반 사업 4"),
    ]
    originals = {str(i): {"benefit_raw": "2026년 1월부터 상시 지원"} for i in range(1, 5)}
    _install(monkeypatch, rows, originals)
    out = pipeline.guide_detail_next(limit=2)
    assert out["count"] == 2
    assert [it["id"] for it in out["items"]] == ["p3", "p4"]  # year_changes 뿐이던 p1·p2 는 빠진다
    assert all("year_changes" not in it["missing_details"] for it in out["items"])
