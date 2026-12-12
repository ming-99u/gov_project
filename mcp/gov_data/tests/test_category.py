"""1차 분류(category) — '돌봄' 만 보고 육아로 몰지 않는다 (2026-12-12 점검).

실제 오분류 4건: '돌봄취약계층'(천원한끼 식사 지원)·'경로식당'·'장애인활동지원' 처럼
노인·장애인·취약계층 돌봄이 육아로 올라갔다. 아이를 돌보는 문맥일 때만 육아다.
"""

from gov_data.core import normalize as n


def test_child_care_stays_yuga():
    assert n.category("아이돌봄서비스 지원", "만 12세 이하 아동") == "육아"
    assert n.category("영유아 보육료 지원", "") == "육아"
    assert n.category("지역아동센터 운영비", "초등돌봄") == "육아"
    # 아이 낱말이 없어도 '돌봄' 이 아이 문맥이면(노인·장애인 표지 없음) 예전처럼 육아
    assert n.category("돌봄 서비스 이용권", "가정에서 아이를 키우는 가구") == "육아"


def test_adult_care_is_not_yuga():
    # 12-12 점검에서 육아로 잘못 올라간 것들
    assert n.category("천원한끼 식사 지원", "돌봄취약계층") == "기타복지"
    assert n.category("경로식당 운영", "돌봄이 필요한 어르신") == "기타복지"
    assert n.category("장애인활동지원", "장애인 돌봄 서비스") == "기타복지"
    assert n.category("노인맞춤돌봄서비스", "") == "기타복지"


def test_other_categories_unchanged():
    assert n.category("청년 월세 지원", "만 19~34세 청년") == "청년"
    assert n.category("출산축하금", "출산 가정") == "출산"
    assert n.category("전세자금 대출이자 지원", "") == "주거"
    assert n.category("창업 사업화 지원", "예비창업자") == "창업"
    assert n.category("아무 표지 없는 사업", "") == "기타복지"
    # 아이 낱말이 있으면 성인 돌봄 낱말이 섞여 있어도 육아 (예: 취약계층 아동 지원)
    assert n.category("취약계층 아동 학습 지원", "노인·장애인 가구의 아동") == "육아"
    # default 는 마지막에만 쓰인다
    assert n.category("아무 표지 없는 사업", default="기타복지") == "기타복지"
