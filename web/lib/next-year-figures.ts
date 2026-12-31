/**
 * /next-year 허브에 싣는 '이미 고시된 숫자' — 서버 화면(app/next-year)에서만 쓴다.
 * lib/next-year.ts 는 홈(클라이언트)도 읽으므로 계산기 상수를 끌어오지 않게 파일을 나눴다.
 */
import { BASE_MONTHLY_INCOME, MEDIAN_INCOME_PREV, MEDIAN_INCOME_YEAR } from "./median-income";
import { RULES_YEAR, UNEMPLOYMENT, UNEMPLOYMENT_PREV, unemploymentLower } from "./calc-rules";

const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
const pct = (now: number, prev: number) => `${(((now - prev) / prev) * 100).toFixed(2).replace(/\.?0+$/, "")}%`;

/**
 * 허브에 이미 고시된 숫자를 싣는다 (2026-12-31 점검).
 *
 * 전에는 행마다 '언제 정해지는지'만 적어, 최저임금은 '확정' 표시인데 금액이 없었고 2027 기준 중위소득은
 * 7월에 고시됐는데도 '발표 예정'으로 남아 있었다. 계산기가 쓰는 같은 상수(lib/median-income.ts·lib/calc-rules.ts)를
 * 읽으므로 새 해로 바꿀 때 따로 고칠 곳이 없다. 상수의 연도가 허브 연도와 다르면(아직 전환 전) null — 일정만 보인다.
 */
export function confirmedFigures(year: number): { minWage: string | null; medianIncome: string | null; unemploymentLower: string | null } {
  const minWage =
    RULES_YEAR === year
      ? `${year}년 최저임금은 시급 ${won(UNEMPLOYMENT.minWageHourly)}이에요. ${year - 1}년 ${won(UNEMPLOYMENT_PREV.minWageHourly)}보다 ${won(
          UNEMPLOYMENT.minWageHourly - UNEMPLOYMENT_PREV.minWageHourly
        )}(${pct(UNEMPLOYMENT.minWageHourly, UNEMPLOYMENT_PREV.minWageHourly)}) 올랐고, 주 40시간(월 209시간) 기준 월 ${won(
          UNEMPLOYMENT.minWageHourly * 209
        )}이에요. 1월 1일부터 적용돼요.`
      : null;
  const medianIncome =
    MEDIAN_INCOME_YEAR === year
      ? `${year}년 기준 중위소득은 1인 가구 월 ${won(BASE_MONTHLY_INCOME[1])}, 4인 가구 월 ${won(BASE_MONTHLY_INCOME[4])}이에요(${
          MEDIAN_INCOME_PREV.year
        }년 4인 ${won(MEDIAN_INCOME_PREV.four)}보다 ${pct(BASE_MONTHLY_INCOME[4], MEDIAN_INCOME_PREV.four)} 인상). 생계·의료·주거급여 자격의 기준선이 됩니다.`
      : null;
  const lower =
    RULES_YEAR === year
      ? `최저임금에 연동되는 하한액은 하루 8시간 기준 ${won(unemploymentLower(8))}으로 정해졌어요. 상한액은 시행령 개정 전이라 아직 ${won(
          UNEMPLOYMENT.dailyUpper
        )}이고, 하한이 더 커서 전일제는 하한액을 받아요.`
      : null;
  return { minWage, medianIncome, unemploymentLower: lower };
}
