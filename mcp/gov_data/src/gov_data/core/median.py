"""기준 중위소득 표 — 원문에 적힌 '옛 기준 금액'을 2차 가공이 그대로 옮기지 않게 본다.

2026-12-04 실제 문제: 세종시 청년 구직활동비 원문에는 `1인 기준 3,342,668원`(2024년 고시 150%)이 적혀 있고,
웹 상세 페이지의 환산표는 2026년 고시(1인 150% = 3,846,357원)를 보여 줘서 한 화면에 두 숫자가 어긋났다.
원문 숫자를 고쳐 쓸 수는 없으니(규칙 3항), 2차 가공에서는 **%만 남기고 옛 금액은 target 에서 뺀다**.
웹은 화면에서 그 이유를 한 줄로 안내한다(web/lib/median-threshold.ts 의 staleMedianAmounts).

숫자는 웹의 기본값(web/lib/median-income.ts)과 같고, 운영에서는 DB(curated_pages kind='calc_rule',
slug='welfare')가 웹 표를 덮어쓸 수 있다. 여기 값은 '지금 고시와 같은가'를 보는 기준선일 뿐이라,
1월 고시가 바뀌면 두 파일을 함께 고친다 — 두 값이 어긋나면 tests/test_median_consistency.py 가 잡는다.
"""

from __future__ import annotations

import re

# 기준 중위소득 고시 연도 — 화면 문구·검사 메시지에 쓴다
YEAR = 2027

# 가구원 수(1~7인)별 기준 중위소득 100% (월, 원) — 보건복지부 2027년 기준 중위소득(중앙생활보장위원회 2026.7.28 의결)
# (웹은 화면 표에 1~6인까지만 그리고, 8인 이상은 1인 증가분 1,023,464원을 더한다)
# 2026년(고시 제2025-135호): 1인 2,564,238 · 4인 6,494,738 — 2026-12-20 에 웹(web/lib/median-income.ts)과 함께 바꿨다.
BASE_MONTHLY_INCOME: dict[int, int] = {
    1: 2_736_042,
    2: 4_480_645,
    3: 5_718_091,
    4: 6_929_885,
    5: 8_063_019,
    6: 9_129_201,
    7: 10_152_665,
}

# "기준 중위소득 150%", "기준중위소득 120%"
_PCT_RE = re.compile(r"중위\s*소득\s*(?:의\s*)?(\d{2,3}(?:\.\d+)?)\s*%")
# "3,342,668원", "3342668원" — 소득 기준은 100만 원보다 크다
_AMOUNT_RE = re.compile(r"(\d{1,3}(?:,\d{3})+|\d{4,})\s*원")

# 옛 금액으로 보는 허용 오차 — 버림·반올림 차이(1원)는 다른 금액이 아니다
TOLERANCE = 0.02
# 이보다 작은 금액은 소득 기준이 아니다 (지원금·월세 금액과 헷갈리지 않게)
MIN_INCOME = 1_000_000


def amount_for(percent: float, household: int = 1) -> int:
    """기준 중위소득 `percent`% 의 `household`인 가구 월 소득 (원 단위 버림 — 화면 표와 같다)."""
    return int(BASE_MONTHLY_INCOME.get(household, BASE_MONTHLY_INCOME[1]) * percent / 100)


def _households() -> list[int]:
    return sorted(BASE_MONTHLY_INCOME)


def stale_amounts(text: str, tolerance: float = TOLERANCE) -> list[dict]:
    """`중위소득 N% = X원` 이 지금 고시 표와 맞지 않는 것만 골라 돌려준다.

    돌려주는 값: [{"percent": 150, "amount": 3342668, "expected": 3846357}]  (최대 3개)
    비율 근처(앞 40자·뒤 60자)에 붙은 금액만 본다 — 글의 다른 금액(지원금·월세)과 섞지 않는다.
    """
    found: list[dict] = []
    seen: set[tuple[float, int]] = set()
    for m in _PCT_RE.finditer(text or ""):
        percent = float(m.group(1))
        if not (10 <= percent <= 300):
            continue
        window = text[max(0, m.start() - 40) : m.end() + 60]
        expected = [int(BASE_MONTHLY_INCOME[h] * percent / 100) for h in _households()]
        for am in _AMOUNT_RE.finditer(window):
            amount = int(am.group(1).replace(",", ""))
            if amount < MIN_INCOME:
                continue
            if any(abs(e - amount) <= e * tolerance for e in expected):
                continue  # 지금 고시와 같은 금액
            key = (percent, amount)
            if key in seen:
                continue
            seen.add(key)
            found.append(
                {
                    "percent": int(percent) if percent.is_integer() else percent,
                    "amount": amount,
                    "expected": expected[0],
                }
            )
    return found[:3]


def stale_hint(items: list[dict]) -> str:
    """검사 실패 문구에 붙일 한 줄 — 무엇이 옛 기준인지 사람이 바로 알게."""
    return ", ".join(f"중위소득 {s['percent']}% {s['amount']:,}원(지금 {s['expected']:,}원)" for s in items)
