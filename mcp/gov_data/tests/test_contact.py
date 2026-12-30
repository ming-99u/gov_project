"""문의처 정리 (2026-12-21 · 2026-12-30).

정부24 `문의처` 가 "공공의료팀/041-570-7381||공공의료팀/041-570-7382" 처럼 같은 부서명을 번호마다
되풀이해 상세 문의 칸이 "공공의료팀 041-570-7381, 공공의료팀 041-570-7382" 로 보였다.
2026-12-30: `강은영/063-281-6816` 처럼 담당자 개인 이름이 오면 이름을 빼고 번호만 남긴다.
"""

from gov_data.core import normalize as n
from gov_data.core.adapter import NormalizedProgram
from gov_data.sources.gov24 import Gov24


def test_contact_collapses_repeated_department_name():
    assert n.contact("공공의료팀/041-570-7381||공공의료팀/041-570-7382") == "공공의료팀 041-570-7381, 041-570-7382"
    # 콤마로 이어진 원문도 같은 규칙
    assert n.contact("공공의료팀 041-570-7381, 공공의료팀 041-570-7382") == "공공의료팀 041-570-7381, 041-570-7382"
    # 세 곳이 같은 부서
    assert n.contact("복지과/02-111-1111||복지과/02-222-2222||복지과/02-333-3333") == "복지과 02-111-1111, 02-222-2222, 02-333-3333"


def test_contact_keeps_different_departments_and_single_contact():
    raw = "기획요금과/042-715-6083||동부사업소/042-715-6661"
    assert n.contact(raw) == raw, "부서가 다르면 원문 형식을 그대로 둔다"
    assert n.contact("보육지원과/02-3423-5855") == "보육지원과/02-3423-5855"
    assert n.contact("") == ""
    assert n.contact(None) == ""


def test_gov24_uses_normalized_contact_in_list_and_detail():
    p = Gov24().to_normalized(
        {
            "서비스ID": "O00107400013",
            "서비스명": "가정간호사업",
            "소관기관유형": "시군구",
            "소관기관명": "충청남도 천안시",
            "전화문의": "공공의료팀/041-570-7381||공공의료팀/041-570-7382",
            "지원대상": "환자",
            "지원내용": "방문간호",
        }
    )
    assert p.contact == "공공의료팀 041-570-7381, 041-570-7382"

    merged = Gov24().merge_detail(
        NormalizedProgram(source="gov24", source_id="O00107400013", name="가정간호사업", url=""),
        {"detail": {"문의처": "공공의료팀/041-570-7381||공공의료팀/041-570-7382"}, "conditions": {}},
    )
    assert merged.contact == "공공의료팀 041-570-7381, 041-570-7382"


def test_contact_drops_personal_name():
    # 전주시 수도요금 감면 문의처 "강은영/063-281-6816" — 담당자 개인 이름은 뺀다
    assert n.contact("강은영/063-281-6816") == "063-281-6816"
    assert n.contact("강은영/063-281-6816||김철수/063-281-6817") == "063-281-6816, 063-281-6817"
    assert n.contact("강은영/063-281-6816||복지정책과/043-850-5946") == "063-281-6816, 복지정책과 043-850-5946"
    # 2~4글자 부서 이름은 그대로 — 끝글자로 사람 이름과 가린다
    assert n.contact("보육지원과/02-3423-5855") == "보육지원과/02-3423-5855"
    assert n.contact("복지과/063-281-0000") == "복지과/063-281-0000"
    assert n.contact("기획팀/02-111-2222") == "기획팀/02-111-2222"


def test_gov24_to_normalized_drops_personal_contact():
    p = Gov24().to_normalized(
        {
            "서비스ID": "464000000134",
            "서비스명": "전주시 수도요금 감면",
            "소관기관유형": "시군구",
            "소관기관명": "전북특별자치도 전주시",
            "전화문의": "강은영/063-281-6816",
            "신청기한유형": "상시신청",
            "신청기한": "상시",
        }
    )
    assert p.contact == "063-281-6816"
