"""신청기간 문구 → (시작, 종료). 끝 날짜에 연도가 없는 한글 표기를 읽는다."""

from datetime import date

from gov_data.core import normalize as n


def test_end_without_year_inherits_start_year():
    assert n.period("2026년 9월 16일 ~ 10월 9일, 18:00") == (date(2026, 9, 16), date(2026, 10, 9))
    assert n.period("2026.11.3 ~ 11.30") == (date(2026, 11, 3), date(2026, 11, 30))


def test_end_before_start_rolls_to_next_year():
    assert n.period("2026년 12월 1일 ~ 1월 15일") == (date(2026, 12, 1), date(2027, 1, 15))


def test_full_dates_and_single_date_unchanged():
    assert n.period("2026-05-01 ~ 2026-11-30") == (date(2026, 5, 1), date(2026, 11, 30))
    assert n.period("2026년 9월 16일부터") == (date(2026, 9, 16), None)
    assert n.period("상시") == (None, None)


def test_real_gov24_shapes():
    """정부24 '신청기한' 실제 문구 (2026-11-10 staging 에서 끝났는데 모집중으로 남아 있던 것들)"""
    assert n.period("2026. 2. 2.~11. 30.(예산 집행상황에 따라 변경)")[1] == date(2026, 11, 30)
    assert n.period("2026. 3. 25.(수) ~ 4. 7.(화) * 신청 시기 매년 변동")[1] == date(2026, 4, 7)
    assert n.period("[3차] 2026년 10월 26일 ~ 11월 6일")[1] == date(2026, 11, 6)
    assert n.period("○ 2026년 2학기 학습비 대출 : 2026. 7.1.(수)~11.17.(화)")[1] == date(2026, 11, 17)
    assert n.period("2026. 2. 24~3. 10")[1] == date(2026, 3, 10)
    assert n.period("2026.03.01 ~ 예산 소진 시까지") == (date(2026, 3, 1), None)
    assert n.period("2026. 3. 3. ~ 자금 소진 시 (문의 062-410-6114)")[1] is None
