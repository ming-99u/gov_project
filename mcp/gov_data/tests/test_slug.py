"""글 주소(slug) — 낱말 사이 구분자는 하이픈으로 잇는다 (2026-12-06).

`함안 출산지원금 100만·둘째 300만` 처럼 가운뎃점·슬래시·쉼표로 이어진 이름을 그냥 지우면
`100만둘째-300만` 이 되어 주소만 봐도 무슨 말인지 알 수 없다. 지금 발행되는 글부터는
`100만-둘째-300만` 처럼 구분자를 하이픈으로 잇는다.

**이미 발행된 글의 주소는 그대로다** — publish 는 새로 넣을 때만 slug 를 만들고, 갱신할 때는 건드리지 않는다.
"""

from __future__ import annotations

import hashlib

from gov_data.core import normalize as n


def _hash(source: str, source_id: str) -> str:
    return hashlib.sha1(f"{source}:{source_id}".encode()).hexdigest()[:8]


def test_separators_become_hyphens():
    got = n.slug("함안 출산지원금 100만·둘째 300만", "bokjiro_local", "X1")
    assert got == f"함안-출산지원금-100만-둘째-300만-{_hash('bokjiro_local', 'X1')}"


def test_slash_comma_and_middle_dots():
    assert n.slug("청년/신혼부부 주거,월세 지원", "gov24", "1").startswith("청년-신혼부부-주거-월세-지원-")
    assert n.slug("가족돌봄·간병 ㆍ 요양", "gov24", "2").startswith("가족돌봄-간병-요양-")
    assert n.slug("A·B/C", "gov24", "3").startswith("a-b-c-")


def test_no_double_hyphen_or_edge_hyphen():
    got = n.slug("  · 100만 ·· 둘째 · ", "gov24", "4")
    assert "--" not in got
    assert not got.startswith("-")
    assert got.startswith("100만-둘째-")


def test_plain_name_unchanged():
    """구분자가 없던 이름은 예전과 같은 주소가 나온다 — 이 규칙을 고쳐도 같은 결과."""
    assert n.slug("청년 월세 지원", "gov24", "abc") == f"청년-월세-지원-{_hash('gov24', 'abc')}"
    assert n.slug("", "gov24", "abc") == f"program-{_hash('gov24', 'abc')}"


def test_long_name_is_truncated_without_trailing_hyphen():
    got = n.slug("가" * 60, "gov24", "5")
    assert got.startswith("가" * 48 + "-")
    assert "--" not in got


# ── 숫자 표기 (2026-12-16 점검) ────────────────────────────────
# 예전에는 천 단위 쉼표가 하이픈이 되고(`1,500` → `1-500`), 소수점·퍼센트가 지워져
# `3.0%` → `30`, `1.25%` → `125` 가 됐다. 화면 제목은 맞는데 주소만 숫자가 틀렸다.


def test_thousand_separator_is_dropped_not_hyphenated():
    got = n.slug("장애인 보조공학기기 지원, 1인당 1,500만원(중증 2,000만원)", "bokjiro", "7")
    assert got == f"장애인-보조공학기기-지원-1인당-1500만원-중증-2000만원-{_hash('bokjiro', '7')}"
    assert "1-500" not in got


def test_parentheses_and_brackets_become_separators():
    # 2026-12-17: `50만원(2인 이상)` → `50만원2인-이상`, `가축(오리)` → `가축오리` 로 낱말이 붙었다
    assert n.slug("출산축하금 50만원(2인 이상) 지급", "gov24", "15").startswith("출산축하금-50만원-2인-이상-지급-")
    assert n.slug("가축(오리) 사육제한 보상금 지급", "gov24", "16").startswith("가축-오리-사육제한-보상금-지급-")
    assert n.slug("채용 공고[수학,지리] 안내", "gov24", "17").startswith("채용-공고-수학-지리-안내-")
    got = n.slug("지원금(2026년) 안내", "gov24", "18")
    assert "--" not in got and not got.startswith("-")


def test_decimal_percent_reads_as_written():
    assert n.slug("생활안정자금 이차보전, 대출금리 3.0% 이내 보전", "bokjiro", "8").startswith(
        "생활안정자금-이차보전-대출금리-3퍼센트-이내-보전-"
    )
    assert n.slug("산재근로자 생활안정자금 융자, 연 1.25%·세대당 2,000만원", "bokjiro", "9").startswith(
        "산재근로자-생활안정자금-융자-연-1점25퍼센트-세대당-2000만원-"
    )
    # 0 이 아닌 소수는 자릿수를 살린다 — 1.05% 가 15% 가 되면 안 된다
    assert n.slug("금리 1.05%", "bokjiro", "10").startswith("금리-1점05퍼센트-")


def test_percent_without_decimal():
    assert n.slug("본인부담금 90% 지원", "bokjiro", "11").startswith("본인부담금-90퍼센트-지원-")
    assert n.slug("비용 50~80%", "bokjiro", "12").startswith("비용-50-80퍼센트-")


def test_dotted_date_is_joined_with_hyphen():
    assert n.slug("2026.12.15. 접수 시작", "gov24", "13").startswith("2026-12-15-접수-시작-")


def test_fullwidth_comma_and_percent():
    assert n.slug("지원금 1，500만원 80％", "gov24", "14").startswith("지원금-1500만원-80퍼센트-")
