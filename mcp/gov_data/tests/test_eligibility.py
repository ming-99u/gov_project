"""자격 요건(elig_*) 규격 검사 — 웹 lib/eligibility.ts 와 키가 같은지까지 (네트워크 없이)."""

import re
from pathlib import Path

from gov_data.core.pipeline import ELIG_CONDITIONS, _program_row, clean_eligibility

WEB = Path(__file__).resolve().parents[3] / "web" / "lib"

OK = {
    "income_max": 140,
    "age_min": 19,
    "age_max": 34,
    "regions": ["제주", "제주"],
    "requires": ["noHome", "newlywed"],
    "confidence": "high",
    "basis": "만 19~34세 무주택 신혼부부, 중위소득 140% 이하",
}


def test_empty_is_none():
    assert clean_eligibility(None) == (None, [])
    assert clean_eligibility({}) == (None, [])
    assert clean_eligibility({"requires": []}) == (None, [])


def test_valid_kept_and_deduped():
    e, errs = clean_eligibility({**OK, "bogus": 1})
    assert errs == []
    assert e == {
        "income_max": 140.0,
        "age_min": 19,
        "age_max": 34,
        "regions": ["제주"],
        "requires": ["noHome", "newlywed"],
        "confidence": "high",
        "basis": OK["basis"],
    }


def test_rejects_bad_values():
    for bad, hint in [
        ({**OK, "age_min": 40, "age_max": 34}, "age_min"),
        ({**OK, "income_max": 9000}, "income_max"),
        ({**OK, "requires": ["noHouse"]}, "requires"),
        ({**OK, "regions": ["제주도"]}, "regions"),  # 웹 프로필은 "제주" 로 저장한다
        ({**OK, "confidence": "sure"}, "confidence"),
        ({k: v for k, v in OK.items() if k != "basis"}, "basis"),
        ({k: v for k, v in OK.items() if k != "confidence"}, "confidence"),
    ]:
        e, errs = clean_eligibility(bad)
        assert e is None and any(hint in x for x in errs), (bad, errs)


def test_program_row_maps_columns_only_when_extracted():
    norm = {"name": "x", "source": "gov24", "source_id": "1"}
    ref = {
        "summary": "s", "target": "t", "amount": "a", "apply_method": "m",
        "deadline": "d", "content_html": "<p>x</p>",
    }
    assert not any(k.startswith("elig_") for k in _program_row(norm, ref) if k != "eligibility_text")
    row = _program_row(norm, {**ref, "eligibility": clean_eligibility(OK)[0]})
    assert row["elig_income_max"] == 140.0
    assert row["elig_age_max"] == 34
    assert row["elig_regions"] == ["제주"]
    assert row["elig_excludes"] == []  # 웹은 null 도 [] 로 읽지만 빈 배열로 명시해 둔다
    assert row["elig_confidence"] == "high"
    assert row["elig_extracted_at"]


def test_condition_keys_match_web():
    """CONDITION_KEYS 가 갈라지면 /me 진단이 조용히 어긋난다 — 웹 파일에서 직접 읽어 비교."""
    src = (WEB / "eligibility.ts").read_text()
    block = re.search(r"CONDITION_KEYS = \[(.*?)\] as const", src, re.S).group(1)
    assert tuple(re.findall(r'"(\w+)"', block)) == ELIG_CONDITIONS


def test_needs_check_kept_trimmed_and_deduped():
    """공고문에만 적힌 요건은 버리지 않고 원문 문구 그대로 둔다 (migration 028)."""
    e, errs = clean_eligibility({**OK, "needs_check": ["탈모증 진단", "  탈모증   진단 ", "강서구 주민등록"]})
    assert errs == []
    assert e["needs_check"] == ["탈모증 진단", "강서구 주민등록"]
    # 한 줄 문자열도 받아 준다
    one, errs = clean_eligibility({**OK, "needs_check": "IQ 71~84"})
    assert errs == [] and one["needs_check"] == ["IQ 71~84"]
    # 비어 있는 항목만 있으면 그 칸은 만들지 않는다
    empty, errs = clean_eligibility({**OK, "needs_check": ["", "  "]})
    assert errs == [] and "needs_check" not in empty


def test_needs_check_rejects_bad_values():
    for bad, hint in [
        ({"needs_check": [1]}, "needs_check"),
        ({"needs_check": "가" * 130}, "120자"),
        ({"needs_check": ["<b>탈모</b>"]}, "HTML"),
        ({"needs_check": [f"요건 {i}" for i in range(9)]}, "8개"),
    ]:
        e, errs = clean_eligibility({**OK, **bad})
        assert e is None and any(hint in x for x in errs), (bad, errs)


def test_needs_check_alone_still_needs_basis():
    """요건만 공고문 확인으로 적어도 근거·신뢰도는 필수 — 근거 없는 판정을 만들지 않는다."""
    e, errs = clean_eligibility({"needs_check": ["탈모증 진단"]})
    assert e is None and any("confidence" in x for x in errs) and any("basis" in x for x in errs)
    ok, errs = clean_eligibility(
        {"needs_check": ["탈모증 진단"], "confidence": "high", "basis": "탈모증 진단을 받은 사람"}
    )
    assert errs == [] and ok["needs_check"] == ["탈모증 진단"]


def test_program_row_maps_needs_check():
    norm = {"name": "x", "source": "gov24", "source_id": "1"}
    ref = {
        "summary": "s", "target": "t", "amount": "a", "apply_method": "m",
        "deadline": "d", "content_html": "<p>x</p>",
    }
    row = _program_row(
        norm,
        {**ref, "eligibility": clean_eligibility({**OK, "needs_check": ["탈모증 진단"]})[0]},
    )
    assert row["elig_needs_check"] == ["탈모증 진단"]
    # 값이 없어도 컬럼 모양은 유지한다 (다른 elig_* 와 같은 규칙 — [] 로 명시)
    assert _program_row(norm, {**ref, "eligibility": clean_eligibility(OK)[0]})["elig_needs_check"] == []
    # 웹이 읽는 칸 이름(Eligibility.needsCheck)과 맞는지
    assert "needsCheck" in (WEB / "eligibility.ts").read_text()
