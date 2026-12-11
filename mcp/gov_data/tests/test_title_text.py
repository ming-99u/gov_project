"""카드 제목 표기 — 붙여 쓴 횟수 단위를 풀어 쓴다.

2026-12-11 점검: `경북 35세 이상 산모 의료비 임신당 최대 50만원` 처럼 원문 공고 제목의
"임신당" 이 목록 카드·상세 제목에 그대로 나갔다. 제목 다듬기 규칙(DB refine_rules)은
가공을 다시 돌려야 반영되므로, 발행·검수 단계에서 같은 표기를 기계적으로 고친다.
"""

from __future__ import annotations

from gov_data.core import normalize, pipeline


def test_title_unit_words_are_spelled_out():
    assert (
        normalize.title_text("경북 35세 이상 산모 의료비 임신당 최대 50만원")
        == "경북 35세 이상 산모 의료비 임신 1회당 최대 50만원"
    )
    assert normalize.title_text("거창군 출산당 100만원") == "거창군 출산 1회당 100만원"
    # 문장 끝·괄호 뒤에서도 같은 표기
    assert normalize.title_text("임신당(1회) 지원") == "임신 1회당(1회) 지원"


def test_title_unit_words_leave_other_words_alone():
    # 임신성 당뇨(임신당뇨)는 횟수 단위가 아니다 — 낱말을 건드리지 않는다
    assert normalize.title_text("임신당뇨 검사비 지원") == "임신당뇨 검사비 지원"
    # 이미 풀어 쓴 제목·흔한 단위는 그대로
    for title in ("임신 1회당 최대 50만원", "1인당 2,000만원", "가구당 월 10만원"):
        assert normalize.title_text(title) == title
    assert normalize.title_text(None) == ""


def test_validate_refined_item_stores_the_fixed_title():
    refined, err = pipeline.validate_refined_item(
        {
            "source": "bokjiro_local",
            "source_id": "3",
            "title": "경북 35세 이상 산모 의료비 임신당 최대 50만원",
            "summary": "35세 이상 산모의 임신·출산 의료비를 최대 50만원까지 지원해요.",
            "target": "- 경북에 사는 35세 이상 산모",
            "amount": "- 임신 1회당 최대 50만원",
            "apply_method": "- 주소지 보건소에 신청",
            "deadline": "상시",
            "content_html": '<p>임신 1회당 최대 50만원</p><a href="https://example.go.kr">원문</a>',
        },
        None,
    )
    assert err is None, err
    assert refined["title"] == "경북 35세 이상 산모 의료비 임신 1회당 최대 50만원"
