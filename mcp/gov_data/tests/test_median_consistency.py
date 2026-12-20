"""중위소득 옛 기준 금액 가드 — 원문 숫자와 화면 환산표가 어긋나지 않게.

2026-12-04 실제 문제: 세종시 청년 구직활동비 원문에 `1인 기준 3,342,668원`(2024년 고시 150%)이 적혀 있는데
상세 페이지 환산표는 2026년 고시(1인 150% = 3,846,357원)를 보여 줘 한 화면에 두 숫자가 어긋났다.

  · 2차 가공(pipeline.check_refined_rules) — 옛 기준 금액을 옮기면 거절한다(%만 남긴다)
  · 화면(web/lib/median-threshold.ts) — 원문 금액이 옛 기준이면 표 위에 왜 다른지 한 줄로 적는다
  · 두 곳이 같은 표를 봐야 하므로 웹의 기본값(web/lib/median-income.ts)과 값을 대조한다
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from gov_data.core import median, pipeline

REPO = Path(__file__).resolve().parents[3]

BASE = {
    "summary": "월 50만 원을 받아요",
    "amount": "월 50만 원",
    "apply_method": "정부24에서 신청",
    "deadline": "2026-12-31",
    "content_html": '<p>본문</p><a href="https://example.go.kr">정부 사이트 원문 보기</a>',
}


def _item(**kw) -> dict:
    return {"source": "gov24", "source_id": "1", "category": "청년", **BASE, **kw}


# ── 표 값 ────────────────────────────────────────────────────
def test_amount_for_matches_notice():
    assert median.amount_for(150, 1) == 4_104_063  # 2027년 1인 150% (버림)
    assert median.amount_for(100, 4) == 6_929_885


def test_web_and_pipeline_tables_agree():
    """웹 화면의 표(web/lib/median-income.ts)와 같은 숫자여야 한다 — 어긋나면 한쪽만 고친 것이다."""
    ts = REPO / "web" / "lib" / "median-income.ts"
    if not ts.exists():  # 다른 트리에서 돌 때(패키지만 배포)는 건너뛴다
        pytest.skip("web/lib/median-income.ts 없음")
    text = ts.read_text(encoding="utf-8")
    block = re.search(r"BASE_MONTHLY_INCOME[^{]*\{(.*?)\}", text, re.S)
    assert block, "BASE_MONTHLY_INCOME 표를 찾지 못했다"
    web = {int(k): int(v.replace("_", "")) for k, v in re.findall(r"(\d)\s*:\s*([\d_]+)", block.group(1))}
    assert web == median.BASE_MONTHLY_INCOME, f"웹 {web} vs 파이프라인 {median.BASE_MONTHLY_INCOME}"
    year = re.search(r"MEDIAN_INCOME_YEAR\s*=\s*(\d{4})", text)
    assert year and int(year.group(1)) == median.YEAR


# ── 판정 ─────────────────────────────────────────────────────
def test_stale_amount_is_found():
    found = median.stale_amounts("만 19~34세, 1인 기준 3,342,668원 (기준중위소득 150% 이하)")
    assert len(found) == 1
    assert found[0]["percent"] == 150
    assert found[0]["amount"] == 3_342_668
    assert found[0]["expected"] == 4_104_063


def test_current_amount_is_not_flagged():
    assert median.stale_amounts("2인 가구 기준중위소득 120% 이하 (5,376,774원)") == []
    # 버림·반올림 차이(1원)는 다른 금액이 아니다
    assert median.stale_amounts("2인 120% = 5,376,775원") == []
    # 2026년 고시 금액(2인 120% 5,039,150원)은 2027년 표로 보면 옛 기준이다
    assert median.stale_amounts("2인 가구 기준중위소득 120% 이하 (5,039,150원)")[0]["amount"] == 5_039_150


def test_small_amounts_and_missing_percent_are_ignored():
    assert median.stale_amounts("중위소득 150% 이하이면 50만 원 지원") == []  # 지원금은 소득 기준이 아니다
    assert median.stale_amounts("월 50만 원을 지원해요") == []


# ── 2차 가공 검사 ────────────────────────────────────────────
def test_refine_rejects_stale_median_amount():
    errs = pipeline.check_refined_rules(_item(target="1인 기준 3,342,668원 (기준중위소득 150% 이하)"))
    joined = " ".join(errs)
    assert "중위소득 환산 금액이 옛 기준" in joined
    assert "3,342,668" in joined and "4,104,063" in joined  # 무엇이 문제인지 숫자로 알려 준다


def test_refine_accepts_percent_only_and_current_amount():
    assert pipeline.check_refined_rules(_item(target="기준중위소득 150% 이하 (가구원 수별 금액은 화면 표 참고)")) == []
    assert pipeline.check_refined_rules(_item(target="2인 가구 기준중위소득 120% 이하 (5,376,774원)")) == []
