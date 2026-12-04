"""2차 가공이 목록으로 보낸 평문 칸을 저장 전에 문자열로 바꾼다.

2026-12-05 실제 사례: 피클 아침 가공이 target·amount 를 JSON 배열로 보냈고, 검증은 통과해
programs.target/amount 에 `["…","…"]` 가 그대로 저장됐다. 상세 본문은 content_html 이라 멀쩡했지만
목록 카드·`/api/programs` 에 JSON 이 그대로 보였다.
"""

from __future__ import annotations

from gov_data.core import pipeline


def test_list_fields_become_plain_text():
    refined, err = pipeline.validate_refined_item(
        {
            "source": "gov24",
            "source_id": "1",
            "summary": "요약",
            "target": ["만 19세 이상", "무주택자"],
            "amount": ["월 10만 원", "최대 12개월"],
            "apply_method": ["주민센터 방문", "신분증 지참"],
            "deadline": "상시",
            "content_html": '<p>본문</p><a href="https://example.go.kr">원문</a>',
        },
        None,
    )
    assert err is None, err
    assert refined["target"] == "- 만 19세 이상\n- 무주택자"
    assert refined["amount"] == "- 월 10만 원\n- 최대 12개월"
    assert refined["apply_method"] == "주민센터 방문 신분증 지참"


def test_plain_strings_are_untouched():
    refined, err = pipeline.validate_refined_item(
        {
            "source": "gov24",
            "source_id": "2",
            "summary": "요약",
            "target": "- 만 19세 이상",
            "amount": "월 10만 원",
            "apply_method": "1. 주민센터 방문",
            "deadline": "상시",
            "content_html": '<p>본문</p><a href="https://example.go.kr">원문</a>',
        },
        None,
    )
    assert err is None, err
    assert refined["target"] == "- 만 19세 이상"
    assert refined["amount"] == "월 10만 원"
