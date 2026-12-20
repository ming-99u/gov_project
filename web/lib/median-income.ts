/**
 * 기준 중위소득 — 해마다 바뀌는 대표적인 법정 수치.
 *
 * 이 파일이 **코드 쪽 기본값**이고, 웹은 Supabase `curated_pages`(kind='calc_rule', slug='welfare')로
 * 같은 값/칸을 덮어쓸 수 있다(lib/calc-rules.ts 의 welfare 규칙). 그래서 1월 고시가 나온 뒤
 * DB 만 고쳐도 계산기·중위소득 환산 표가 배포 없이 새 해 금액으로 바뀐다.
 *
 * 출처: 보건복지부 2027년 기준 중위소득 (중앙생활보장위원회 2026.7.28 의결) — 전년 대비 6.70%(4인 기준) 인상.
 *       급여별 선정기준(생계 32·의료 40·주거 48·교육 50%)은 2026년과 같다.
 *       8인 이상 증가분은 7인 − 6인 금액(10,152,665 − 9,129,201).
 * 2026년(고시 제2025-135호) 값은 MEDIAN_INCOME_PREV 에 남겨 해설의 '이전' 칸에 쓴다.
 */

export const MEDIAN_INCOME_YEAR = 2027;

/** 가구원 수(1~7인)별 기준 중위소득 100% (월, 원) */
export const BASE_MONTHLY_INCOME: Record<number, number> = {
  1: 2_736_042,
  2: 4_480_645,
  3: 5_718_091,
  4: 6_929_885,
  5: 8_063_019,
  6: 9_129_201,
  7: 10_152_665,
};

/** 직전 해(2026년) 1인·4인 기준 중위소득 — 해설의 '이전' 칸 */
export const MEDIAN_INCOME_PREV = { year: 2026, single: 2_564_238, four: 6_494_738 };

/** 8인 이상은 1인 증가마다 이 금액을 더한다 */
export const HOUSEHOLD_INCREMENT = 1_023_464;

/** 기초생활보장 급여별 선정기준 (기준 중위소득 대비 %) */
export const BENEFIT_THRESHOLDS = {
  생계급여: 32,
  의료급여: 40,
  주거급여: 48,
  교육급여: 50,
} as const;

/**
 * 가구원 수에 따른 기준 중위소득 100% 월액.
 * DB 규칙을 받은 화면은 표·증가분을 인자로 넘겨 같은 계산을 한다.
 */
export function baseIncomeFor(
  householdSize: number,
  table: Record<number, number> = BASE_MONTHLY_INCOME,
  increment: number = HOUSEHOLD_INCREMENT
): number {
  const size = Math.max(1, Math.floor(householdSize));
  const base = table[size] ?? table[7];
  if (base === undefined) return 0;
  if (size <= 7) return base;
  return (table[7] ?? base) + increment * (size - 7);
}

/** 월 소득 → 기준 중위소득 대비 % (소수 한 자리) */
export function incomeRatio(monthlyIncome: number, householdSize: number): number {
  const base = baseIncomeFor(householdSize);
  if (!base) return 0;
  return Math.round((monthlyIncome / base) * 1000) / 10;
}
