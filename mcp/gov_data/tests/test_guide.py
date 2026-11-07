"""상세 해설(guide) 규격 검사 (네트워크 없이)."""

from gov_data.core.pipeline import clean_guide


def test_empty_is_none():
    assert clean_guide(None) == (None, [])
    assert clean_guide({}) == (None, [])


def test_valid_guide_kept_and_unknown_keys_dropped():
    g, errs = clean_guide(
        {
            "quick": {"who": "만 19~34세 청년", "amount": "월 20만 원", "when": "12월 31일까지"},
            "checklist": ["만 19~34세인가요?", "  "],
            "faq": [{"q": "부모 소득도 보나요?", "a": "원가구 소득을 함께 봐요."}, {"q": "답 없음"}],
            "compare": [{"name": "청년월세 특별지원", "diff": "소득 기준이 달라요.", "slug": "abc-1"}],
            "bogus": "<script>",
        }
    )
    assert errs == []
    assert set(g) == {"quick", "checklist", "faq", "compare"}
    assert g["checklist"] == ["만 19~34세인가요?"]
    assert len(g["faq"]) == 1
    assert g["compare"][0]["slug"] == "abc-1"


def test_too_long_and_markup_are_errors():
    _, errs = clean_guide({"mistakes": ["가" * 300], "documents": ["<b>신분증</b>"]})
    assert any("250자" in e for e in errs)
    assert any("HTML" in e for e in errs)


def test_checklist_mode():
    g, errs = clean_guide({"checklist": ["외국인등록증이 있나요?", "귀화했나요?"], "checklist_mode": "any"})
    assert errs == [] and g["checklist_mode"] == "any"
    _, errs = clean_guide({"checklist": ["a"], "checklist_mode": "some"})
    assert any("checklist_mode" in e for e in errs)
    g, _ = clean_guide({"checklist_mode": "any"})  # 체크리스트가 없으면 mode 도 남기지 않는다
    assert g is None


def test_quick_needs_three():
    _, errs = clean_guide({"quick": {"who": "청년"}})
    assert errs
