"""신청기한 원문 정리 — '신청 불가'·'접수기관 별 상이'를 마감일로 쓰지 않는다 (2026-12-30).

정부24 `신청기한` 에는 날짜 대신 안내 문구가 온다:
  - 충주시 저소득주민 국민건강보험료 지원(439000000833): "신청 불가" (별도 신청 없이 자동 지원)
  - 청양군 독감 예방접종 등: "접수기관 별 상이"
그대로 두면 마감일 칸에 "신청 불가"가 마감일처럼 나간다 — 웹 /open 의 '기간 확인' 상태로 정규화한다.
"""

from gov_data.core import normalize as n
from gov_data.sources.gov24 import Gov24


def test_non_deadline_words_become_period_check():
    assert n.deadline_text("신청 불가") == "기간 확인"
    assert n.deadline_text("신청불가") == "기간 확인"
    assert n.deadline_text("신청불요") == "기간 확인"
    assert n.deadline_text("신청 불요") == "기간 확인"
    assert n.deadline_text("신청 불필요") == "기간 확인"
    assert n.deadline_text("접수기관 별 상이") == "기간 확인"
    assert n.deadline_text("접수기관별상이") == "기간 확인"


def test_real_dates_and_always_are_kept():
    assert n.deadline_text("상시") == "상시"
    assert n.deadline_text("2026.12.29~2026.12.31") == "2026.12.29~2026.12.31"
    assert n.deadline_text("2026년 하반기 예정") == "2026년 하반기 예정"
    assert n.deadline_text("접수기관 별 상이가 아님") == "접수기관 별 상이가 아님"
    assert n.deadline_text("") == ""
    assert n.deadline_text(None) == ""


def test_gov24_to_normalized_turns_deadline_check_into_period_check():
    p = Gov24().to_normalized(
        {
            "서비스ID": "439000000833",
            "서비스명": "저소득주민 국민건강보험료 지원",
            "소관기관유형": "시군구",
            "소관기관명": "충청북도 충주시",
            "전화문의": "복지정책과/043-850-5946",
            "신청기한유형": "직접입력",
            "신청기한": "신청 불가",
        }
    )
    assert p.deadline_text == "기간 확인"
    assert p.recruit_status == "unknown"
    assert p.application_end is None
