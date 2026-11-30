"""지역 보정·시설 이용료 감면 안내 거르기 (2026-12-01).

정부24 는 소관기관유형이 '시군구·광역시도·시도' 일 때만 소관기관명으로 지역을 정했다. 도시공사·시설관리공단·
지방의료원·문화재단·신용보증재단 같은 지자체 산하기관은 유형이 달라 **모든 사업이 '전국'** 으로 들어왔다
(2026-12-01 아침: 시흥도시공사 12건, 강원 원주·영월·속초·삼척의료원 8건, 용산/도봉 시설관리공단 등).
이름으로 보정하되, 근거가 없거나 시·도가 둘 이상 섞이면 손대지 않는 것을 여기서 고정한다.
"""

from gov_data.core import normalize as n
from gov_data.core.pipeline import _without_notices
from gov_data.sources.gov24 import Gov24


def _gov24(**item) -> dict:
    base = {
        "서비스ID": "B55370100044",
        "서비스명": "체육시설 이용요금 감면",
        "소관기관유형": "공사·공단",
        "소관기관명": "시흥도시공사",
        "신청기한유형": "상시신청",
        "신청기한": "상시",
        "지원대상": "국민기초생활수급자",
        "지원내용": "체육시설 이용료 감면(50%)",
        "신청방법": "방문신청",
    }
    base.update(item)
    return base


# ── 기관명으로 지역 보정 ────────────────────────────────────────
def test_region_from_local_public_corporation_names():
    assert n.infer_region("시흥도시공사", "체육시설 이용요금 감면") == ("경기", "시흥시")
    assert n.infer_region("안산도시공사", "어린이 교통안전체험교육") == ("경기", "안산시")
    assert n.infer_region("광주도시관리공사", "공영주차장 요금 감면") == ("광주", "")
    assert n.infer_region("광주교통공사", "도시철도 운임 면제 및 할인") == ("광주", "")
    assert n.infer_region("대구공공시설관리공단", "체육시설 이용요금 감면") == ("대구", "")
    assert n.infer_region("경기평택항만공사", "평택항 화물유치 인센티브 지원") == ("경기", "평택시")


def test_region_from_district_office_and_healthcare_names():
    assert n.infer_region("서울특별시성동구도시관리공단", "체육시설 이용요금 감면") == ("서울", "성동구")
    assert n.infer_region("용산구시설관리공단", "용산청소년센터 프로그램 할인") == ("서울", "용산구")
    assert n.infer_region("도봉구시설관리공단", "공영주차장 이용요금 감면") == ("서울", "도봉구")
    # 지방의료원 — 군 이름이 '군' 없이 붙는다(영월의료원)
    assert n.infer_region("강원특별자치도영월의료원", "퇴원환자 지역사회 연계 서비스") == ("강원", "영월군")
    assert n.infer_region("강원특별자치도원주의료원", "보건의료복지 통합지원") == ("강원", "원주시")
    assert n.infer_region("강원특별자치도속초의료원", "보건의료복지통합지원체계 구축") == ("강원", "속초시")
    assert n.infer_region("강원특별자치도삼척의료원", "삼척의료원 방문재활 서비스") == ("강원", "삼척시")


def test_region_from_foundations_and_agencies():
    assert n.infer_region("재단법인경기문화재단", "예술인 창작기반지원") == ("경기", "")
    assert n.infer_region("(재)달성교육재단", "장애인 대출기간 연장서비스") == ("대구", "달성군")
    assert n.infer_region("전남신용보증재단", "소상공인 리마인드 컨설팅") == ("전남", "")
    assert n.infer_region("목포수산식품지원센터", "자가품질검사 수수료 할인") == ("전남", "목포시")


def test_region_uses_service_name_when_agency_has_none():
    # 기관명에 지역이 없으면 사업명 맨 앞의 지역만 본다
    assert n.infer_region("서민금융진흥원", "전남 중소기업 면접비 지원") == ("전남", "")
    assert n.infer_region("한국장학재단", "경기도 소상공인지원자금보증 지원") == ("경기", "")


def test_region_left_alone_when_uncertain():
    # 중앙부처·전국 기관
    assert n.infer_region("서민금융진흥원", "청년미래적금") is None
    assert n.infer_region("한국토지주택공사", "임대주택 공급") is None
    assert n.infer_region("국립중앙의료원", "응급의료 지원") is None
    # 시·도가 둘 이상 섞이면 어느 쪽인지 정할 수 없다
    assert n.infer_region("국민건강보험공단 서울강원지역본부", "통합돌봄") is None
    # '세종대학교' 는 세종시가 아니다 — 시·도 이름을 줄여 쓰는 경우는 '세종시' 로만 인정
    assert n.infer_region("세종대학교", "장학금") is None
    # 이름만으로 지역을 단정할 수 없는 기관
    assert n.infer_region("남도장학회", "남도장학회 장학금") is None
    # 사업명 중간의 지역명은 근거로 쓰지 않는다(맨 앞만)
    assert n.infer_region("서민금융진흥원", "청년 취업 지원(서울)") is None


def test_region_when_jeju_uses_web_key():
    assert n.infer_region("제주관광공사", "관광 지원") == ("제주", "")
    assert n.infer_region("제주특별자치도 서귀포시", "청년 지원") == ("제주", "서귀포시")


def test_gov24_normalized_gets_corrected_region():
    p = Gov24().to_normalized(_gov24())
    assert (p.region, p.district) == ("경기", "시흥시")

    # 소관기관유형이 시군구면 지금처럼 소관기관명을 그대로 쓴다
    p = Gov24().to_normalized(
        _gov24(**{"소관기관유형": "시군구", "소관기관명": "경기도 시흥시", "서비스명": "동네관리소 집수리"})
    )
    assert (p.region, p.district) == ("경기", "시흥시")

    # 전국 기관은 그대로 전국
    p = Gov24().to_normalized(_gov24(**{"소관기관명": "서민금융진흥원", "서비스명": "햇살론일반"}))
    assert (p.region, p.district) == ("전국", "")


# ── 시설 이용료 감면 안내 거르기 ────────────────────────────────
def _notice(name: str, benefit: str, apply_text: str = "방문신청", target: str = "국가유공자") -> dict:
    return {"name": name, "benefit_raw": benefit, "apply_raw": apply_text, "target_raw": target}


def test_facility_notices_are_caught():
    assert n.is_facility_notice(
        _notice(
            "체육시설 이용요금 감면", "체육시설 이용요금 감면(50%) - 국가유공자, 장애인", "정부24온라인신청||방문신청"
        )
    )
    assert n.is_facility_notice(
        _notice("공영주차장 요금 감면", "행정정보공동이용센터 연계 공영주차장 이용요금 자동감면 - 국가유공자 100%")
    )
    assert n.is_facility_notice(
        _notice(
            "승촌보 캠핑장 이용요금 감면",
            "이용료 감면(30%) - 「주민등록법」에 따라 광주광역시에 주소를 둔 사람 …",
            "기타 온라인신청||방문신청",
        )
    )
    assert n.is_facility_notice(_notice("도시철도 운임 면제 및 할인", "도시철도 이용요금 면제"))
    assert n.is_facility_notice(
        _notice("용산청소년센터 프로그램 할인(가임여성)", "수영 프로그램에 한하여 13~55세 여성 10% 할인")
    )
    assert n.is_facility_notice(
        _notice(
            "거주자우선주차 요금감면",
            "도봉구 주차장설치 및 관리 조례에 따른 대상자 이용료 감면 - 국가유공자(80%), 장애인(80%)",
        )
    )
    assert n.is_facility_notice(_notice("장사시설 이용요금 감면", "국가유공자, 기초생활수급자 화장비용 감면"))


def test_real_support_programs_are_not_caught():
    # 실제 지원금이 있는 사업 — 이름이 '이용료 지원' 이고 금액이 있다
    assert not n.is_facility_notice(
        _notice(
            "스터디카페·독서실 이용료 지원",
            "관내 대학 4학년·취업준비생에게 이용료 연간 1회 최대 10만 원 지원",
            "기타 온라인신청||방문신청",
        )
    )
    # 감면이어도 지원금·지급이 함께 있으면 실제 사업이다
    assert not n.is_facility_notice(
        _notice("체육시설 이용료 감면 및 지원금 지급", "체육시설 이용료 50% 감면, 저소득 청소년 지원금 5만 원 지급")
    )
    # 신청 절차(서류·접수·심사)가 있으면 안내형 공고가 아니다
    assert not n.is_facility_notice(
        _notice("체육시설 이용요금 감면", "체육시설 이용료 감면(50%)", "신청서와 구비서류를 접수처에 제출")
    )
    # 시설 감면이 아닌 다른 감면
    assert not n.is_facility_notice(_notice("전기요금 감면", "에너지바우처로 전기요금 감면"))


def test_queue_drops_facility_notices():
    rows = [
        {
            "source_id": "1",
            "normalized": {
                "name": "체육시설 이용요금 감면",
                "benefit_raw": "이용요금 50% 감면",
                "apply_raw": "방문신청",
            },
        },
        {
            "source_id": "2",
            "normalized": {"name": "청년월세 지원", "benefit_raw": "월 20만 원", "apply_raw": "온라인신청"},
        },
    ]
    kept = _without_notices(rows)
    assert [r["source_id"] for r in kept] == ["2"]
