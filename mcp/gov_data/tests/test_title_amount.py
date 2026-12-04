"""제목 금액 ↔ 본문 금액 대조 검수 (2026-12-04).

목록 카드와 상세가 서로 다른 금액을 말하지 않도록, 제목에 적힌 금액이 본문에 없으면 가공을 거절한다.
"""
from gov_data.core import amounts


def test_amounts_in_reads_korean_units():
    assert amounts.amounts_in("월 20만원 지원") == {200_000}
    assert amounts.amounts_in("최대 3,000,000원") == {3_000_000}
    assert amounts.amounts_in("1억 2,000만원 한도") == {120_000_000}
    assert amounts.amounts_in("3억원") == {300_000_000}
    assert amounts.amounts_in("20만 원") == {200_000}
    assert amounts.amounts_in("청년 지원사업") == set()


def test_same_amount_different_unit_passes():
    # "20만원" 과 "200,000원" 은 같은 금액이다
    assert amounts.title_amount_conflicts("청년 월세 20만원 지원", ["월 200,000원을 12개월"]) == []
    assert amounts.title_amount_conflicts("청년 월세 20만원 지원", ["<p>월 20만 원 지급</p>"]) == []


def test_conflicting_title_amount_is_reported():
    assert amounts.title_amount_conflicts("청년 월세 20만원 지원", ["월 15만원을 12개월"]) == [200_000]
    # 본문에 금액이 아예 없으면 비교할 수 없으므로 통과 (금액을 지운 글이 아니다)
    assert amounts.title_amount_conflicts("청년 월세 20만원 지원", ["청년을 위한 지원"]) == []
    # 제목에 금액이 없으면 볼 것도 없다
    assert amounts.title_amount_conflicts("청년 월세 지원", ["월 15만원"]) == []


def test_describe_is_readable():
    assert amounts.describe([200_000, 20_000_000, 300_000_000]) == "20만원·2,000만원·3억원"
