/**
 * 공고문 속 "기준 중위소득 N%" 를 가구원 수별 원화 금액으로 환산한다.
 * 원문 숫자를 바꾸지 않고 보건복지부 고시표로 계산만 하므로 지어낸 정보가 아니다.
 *
 * 표의 기본값은 lib/median-income.ts(2026년 고시)이고, 상세 페이지의 중위소득 표 상자(components/MedianIncomeBox.tsx)는
 * DB(calc_rule 'welfare')로 덮어쓴 표를 쓴다 — 1월 고시가 바뀌면 DB만 고쳐도 새 금액으로 보인다.
 */
import { BASE_MONTHLY_INCOME, YEAR } from "./eligibility";

const PCT_RE = /중위\s*소득\s*(?:의\s*)?(\d{2,3}(?:\.\d+)?)\s*(?:%|퍼센트)/g;

/** 텍스트들에서 중위소득 비율(%)을 뽑는다 — 중복 제거, 오름차순, 최대 3개 */
export function extractMedianPercents(...texts: (string | null | undefined)[]): number[] {
  const found = new Set<number>();
  for (const t of texts) {
    if (!t) continue;
    for (const m of Array.from(t.replace(/<[^>]+>/g, " ").matchAll(PCT_RE))) {
      const p = Number(m[1]);
      if (p >= 10 && p <= 300) found.add(p);
    }
  }
  return Array.from(found).sort((a, b) => a - b).slice(0, 3);
}

export interface MedianRow {
  household: number;
  base: number;
  amounts: number[];
}

/** 1~6인 가구 표 (월, 원 단위 버림) */
export function medianTable(percents: number[], maxHousehold = 6): MedianRow[] {
  return Array.from({ length: maxHousehold }, (_, i) => {
    const base = BASE_MONTHLY_INCOME[i + 1];
    return { household: i + 1, base, amounts: percents.map((p) => Math.floor((base * p) / 100)) };
  });
}

export const MEDIAN_YEAR = YEAR;
