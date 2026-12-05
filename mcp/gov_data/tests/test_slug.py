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
