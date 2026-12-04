"""제목과 본문의 금액 대조 — 게시 전 검수.

왜 필요한가 (2026-12-04)
  수집 원문 제목에 적힌 금액이 2차 가공 뒤 본문 금액과 어긋나는 일이 있었다. 예를 들어 제목은
  "월 20만원"인데 본문은 "월 15만원"으로 정리되면, 목록 카드와 상세 첫 문장이 서로 다른 숫자를 말한다.
  이용자는 어느 쪽이 맞는지 알 수 없고, 그 화면은 곧 신뢰를 잃는다.

  그래서 가공이 끝난 글의 **제목에 있는 금액이 본문(amount·summary·content_html) 어디에도 없으면**
  검수에서 걸러 낸다. 금액을 빼고 제목을 다시 쓰거나, 본문과 같은 금액으로 고쳐 다시 넣으면 된다.

  금액 표기는 만원/억원/원이 섞여 쓰이므로 전부 원 단위 정수로 바꿔 비교한다
  ("20만원" == "200,000원" == "20만 원").
"""

from __future__ import annotations

import re
from collections.abc import Sequence

# "1억 2,000만원" · "1억2천만원" · "20만 원" · "2,000,000원" · "3억원" · "20만원"
_WON = re.compile(
    r"(?:(?P<eok>\d[\d,]*)\s*억\s*)?"
    r"(?:(?P<cheon>\d)\s*천\s*만\s*)?"
    r"(?:(?P<man>\d[\d,]*)\s*만\s*)?"
    r"(?:(?P<won>\d[\d,]*)\s*)?원"
)


def _num(raw: str | None) -> int:
    return int(raw.replace(",", "")) if raw else 0


def amounts_in(text: str | None) -> set[int]:
    """글에 적힌 금액을 원 단위 정수 집합으로. 금액이 없으면 빈 집합."""
    if not text:
        return set()
    found: set[int] = set()
    for m in _WON.finditer(text):
        value = 0
        if m.group("eok"):
            value += _num(m.group("eok")) * 100_000_000
        if m.group("cheon"):
            value += _num(m.group("cheon")) * 10_000_000
        if m.group("man"):
            value += _num(m.group("man")) * 10_000
        if m.group("won"):
            value += _num(m.group("won"))
        if value:
            found.add(value)
    return found


def plain(html: str | None) -> str:
    """content_html 에서 태그만 걷어 낸 글 — 금액 표기를 찾기 위해."""
    return re.sub(r"<[^>]+>", " ", html or "")


def title_amount_conflicts(title: str | None, body_parts: Sequence[str | None]) -> list[int]:
    """제목 금액 중 본문에 없는 것. 본문에 금액이 아예 없으면 빈 목록(비교할 수 없으므로 통과)."""
    title_amounts = amounts_in(title)
    if not title_amounts:
        return []
    body_amounts: set[int] = set()
    for part in body_parts:
        body_amounts |= amounts_in(part)
    if not body_amounts:
        return []
    return sorted(a for a in title_amounts if a not in body_amounts)


def describe(amounts: list[int]) -> str:
    """오류 문구용 — 20,000,000 → '2,000만원' 처럼 읽기 쉽게."""
    out = []
    for a in amounts:
        if a % 100_000_000 == 0:
            out.append(f"{a // 100_000_000}억원")
        elif a % 10_000 == 0:
            out.append(f"{a // 10_000:,}만원")
        else:
            out.append(f"{a:,}원")
    return "·".join(out)
