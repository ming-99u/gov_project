from gov_data.core.pipeline import thin_fields


def test_thin_source_is_flagged():
    # 2026-11-10 에 보류한 영천 가정위탁아동 양육보조금 — 대상 한 줄, 신청 "방문신청"
    thin = {
        "target_raw": "○ 만18세미만 가정위탁아동 및 만24세미만 보호연장 아동 포함",
        "benefit_raw": "아동당 월40만원, 32명(예산한도내)",
        "apply_raw": "방문신청",
    }
    assert thin_fields(thin) == ["target", "apply"]


def test_criteria_counts_toward_target_and_short_amount_is_fine():
    # 대상 칸은 짧아도 선정기준이 길면 얇지 않다. 지원 내용은 금액 한 마디면 충분하다
    ok = {
        "target_raw": "신혼부부",
        "criteria_raw": "부부 모두 관내 거주자, 혼인신고일 기준 3년 이내, 세대원 모두 무주택, 부부 합산 연 소득 85백만원 이하",
        "benefit_raw": "주택자금 대출잔액 1.5% 지원 100만원 한도",
        "apply_raw": "부부 중 한 명이 제출서류를 갖추어 군청에 직접 방문해 신청",
    }
    assert thin_fields(ok) == []
