"""2차 가공 대기열의 순서 — **최근 등록·수정 공고 먼저, 그 안에서 수요(조회수) 높은 것 먼저**.

예전에는 `collected_at`(큐에 들어온 시각) 오름차순이었다 — 먼저 수집된 것부터 처리하는 FIFO 라,
2026-11-24 기준 10,721건 백로그에서는 몇 달 전에 수집만 되고 방치된 상시 사업이 하루 80건을 다 먹었다.
그 사이 새로 올라온 공고(검색 유입이 실제로 붙는 글)는 큐 뒤로 밀렸다.

그래서 순서를 두 신호의 점수로 바꾼다.

    점수 = 0.6 × 최신도 + 0.4 × 수요

  · 최신도 — 등록·수정일이 `RECENCY_HORIZON_DAYS`(180일) 안이면 1.0→0.0 으로 줄어든다. 날짜를 못 읽으면 0.5(중립).
    등록·수정일은 staging.item_date(출처가 준 수정일·등록일)를 먼저 보고, 없으면 normalized 의
    source_updated_at·registered_at, 그것도 없으면 collected_at 을 쓴다.
  · 수요 — 정부24 조회수(normalized.extra.views)를 로그로 눌러 1만 회를 1.0 으로 본다. 조회수를 주지 않는
    출처(복지로·K-Startup·온통청년)는 0 이다 — 그 출처는 최신도만으로 줄을 세운다.
    블로그 검색량은 DB 에 없어서(네이버 키가 필요한 값) 순서에는 쓰지 않고, 대기열에 실은 뒤
    `evidence.blog_posts` 로 가공 여부를 정한다(규칙 8항).

둘의 비중은 위 상수로 조정한다. 최신도가 기준선을 만들고(새 공고는 0.6 에서 시작), 조회수가 아주 높은
한 달 전 공고(0.4+0.37≈0.77)는 새 공고를 앞지를 수 있다 — "최근 것을 먼저 보되, 많이 찾는 것은 앞당긴다".

이 모듈은 DB·네트워크를 모른다 — 순서 계산만 하므로 MCP(`staging_next`)와 Actions(`export-pending`)가 같은
함수를 쓴다(두 곳이 같은 대기열을 볼 때 순서가 갈리지 않게).
"""

from __future__ import annotations

import math
from datetime import date

from . import normalize as n

# 최신도·수요의 비중 (합 1.0). 최신도를 조금 더 준다 — 새 공고만으로 하루 분량을 못 채울 때도 있다
RECENT_WEIGHT = 0.6
DEMAND_WEIGHT = 0.4
# 이 기간이 지나면 최신도 0 — 지원사업 공고는 6개월이면 대개 끝났거나 갱신됐다
RECENCY_HORIZON_DAYS = 180
# 이 조회수를 수요 1.0 으로 본다 (정부24 조회수 상위 사업이 10만~55만이라 1만이면 '많이 찾는' 쪽)
VIEWS_AT_FULL = 10_000
# 날짜를 못 읽은 건의 최신도 — 가장 새 것도 가장 오래된 것도 아니게 중립으로 둔다
UNKNOWN_RECENCY = 0.5


def views_of(norm: dict) -> int:
    """정부24 조회수 — 없으면 0. 문자열·실수로 와도 읽는다."""
    raw = (norm.get("extra") or {}).get("views")
    try:
        return max(0, int(raw or 0))
    except (TypeError, ValueError):
        return 0


def posted_on(row: dict) -> date | None:
    """등록·수정일 — 출처가 준 날짜(item_date·normalized)를 먼저, 없으면 collected_at."""
    norm = row.get("normalized") or {}
    day = n.ymd(row.get("item_date")) or n.ymd(norm.get("source_updated_at")) or n.ymd(norm.get("registered_at"))
    if day is not None:
        return day
    raw = row.get("collected_at")
    return n.ymd(raw[:10]) if isinstance(raw, str) and len(raw) >= 10 else None


def recency(row: dict, today: date | None = None) -> float:
    """최신도 0~1 — 등록·수정일이 오늘에 가까울수록 1, `RECENCY_HORIZON_DAYS` 넘으면 0."""
    day = posted_on(row)
    if day is None:
        return UNKNOWN_RECENCY
    days = ((today or n.today()) - day).days
    return max(0.0, min(1.0, 1.0 - max(0, days) / RECENCY_HORIZON_DAYS))


def demand(norm: dict) -> float:
    """수요 0~1 — 조회수를 로그로 눌러 1만 회를 1.0 으로. 조회수가 없는 출처는 0."""
    views = views_of(norm)
    if views <= 0:
        return 0.0
    return min(1.0, math.log10(views + 1) / math.log10(VIEWS_AT_FULL + 1))


def score(row: dict, today: date | None = None) -> float:
    """이 건을 얼마나 먼저 볼지 (0~1, 클수록 먼저)."""
    norm = row.get("normalized") or {}
    return round(RECENT_WEIGHT * recency(row, today) + DEMAND_WEIGHT * demand(norm), 4)


def reason(row: dict, today: date | None = None) -> dict:
    """점수의 근거 — 대기열 항목에 실어 '왜 먼저인지'를 보이게 한다."""
    day = posted_on(row)
    return {
        "score": score(row, today),
        "posted_at": day.isoformat() if day else None,
        "age_days": ((today or n.today()) - day).days if day else None,
        "views": views_of(row.get("normalized") or {}) or None,
    }


def sort(rows: list[dict], today: date | None = None) -> list[dict]:
    """점수 높은 순. 같으면 등록·수정일이 최근인 것 먼저, 그래도 같으면 서버가 준 순서를 지킨다(안정 정렬).

    서버 순서는 부르는 쪽이 `item_date.desc,collected_at.desc` 로 받은 것이라, 점수가 같을 때의 기준으로 충분하다.
    """
    today = today or n.today()

    def key(row: dict):
        day = posted_on(row) or date(1970, 1, 1)
        return (-score(row, today), -day.toordinal())

    return sorted(rows, key=key)
