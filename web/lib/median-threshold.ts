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

/**
 * 원문에 적힌 '중위소득 N% = X원' 중 지금 고시 표와 맞지 않는 것.
 *
 * 2026-12-04 실제 사례: 세종시 청년 구직활동비 원문에는 `1인 기준 3,342,668원`(2024년 기준)이 적혀 있는데
 * 상세 페이지의 환산표는 2026년 고시(1인 150% = 3,846,357원)를 보여 줘서 한 화면에 두 숫자가 어긋났다.
 * 원문 숫자를 고쳐 쓸 수는 없으니(규칙 3항), 금액을 지우지 않고 **환산표 위에 한 줄로 이유를 적는다**.
 *
 * @param texts 공고의 대상·요약 같은 평문 칸
 * @param bases 1인~6인 기준 중위소득 100% (화면이 쓰는 표와 같은 값)
 */
export interface StaleMedianAmount {
  percent: number;
  /** 원문에 적힌 금액(원) */
  amount: number;
  /** 같은 비율의 지금 고시 금액 중 가장 가까운 값 */
  expected: number;
}

export function staleMedianAmounts(
  texts: (string | null | undefined)[],
  bases: number[],
  tolerance = 0.02
): StaleMedianAmount[] {
  if (!bases.length) return [];
  const PCT = /중위\s*소득\s*(?:의\s*)?(\d{2,3}(?:\.\d+)?)\s*%/g;
  const AMOUNT = /(\d{1,3}(?:,\d{3})+|\d{4,})\s*원/g;
  const out: StaleMedianAmount[] = [];
  const seen = new Set<string>();
  for (const raw of texts) {
    const text = (raw ?? "").replace(/<[^>]+>/g, " ");
    if (!text.includes("중위")) continue;
    for (const m of Array.from(text.matchAll(PCT))) {
      const percent = Number(m[1]);
      if (!(percent >= 10 && percent <= 300)) continue;
      const at = m.index ?? 0;
      // 비율 바로 앞뒤에 붙어 있는 금액만 본다 — 글 전체의 다른 금액(지원금 등)과 섞지 않게
      const window = text.slice(Math.max(0, at - 40), at + m[0].length + 60);
      for (const a of Array.from(window.matchAll(AMOUNT))) {
        const amount = Number(a[1].replace(/,/g, ""));
        if (amount < 1_000_000) continue; // 월 소득 기준은 100만 원보다 크다 (지원금과 헷갈리지 않게)
        const expected = bases.map((b) => Math.floor((b * percent) / 100));
        if (expected.some((e) => Math.abs(e - amount) <= e * tolerance)) continue; // 지금 고시와 같은 금액
        const key = `${percent}:${amount}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ percent, amount, expected: expected[0] });
      }
    }
  }
  return out.slice(0, 3);
}
