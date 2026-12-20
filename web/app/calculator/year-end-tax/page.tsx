import { loadCalcNextSteps } from "@/lib/calc-next-steps";
import { buildCalcLookup } from "@/lib/calc-lookup";
import { DEFAULT_CALC_RULES, INSURANCE_PREV } from "@/lib/calc-rules";
import CalcLookup from "@/components/CalcLookup";
import YearEndTaxCalculator from "./YearEndTaxCalculator";

// 2026년 귀속 연말정산이라 4대 보험료 어림은 2026년 요율로 한다 (국민연금 상한은 하반기 값 659만 원으로 단순화).
// 2026-12-20 추가. 계산식은 lib/calc-pay.ts, 해설은 lib/calc-guides.ts.
// 다른 계산기처럼 배포 때 만든 HTML 을 그대로 쓴다(docs/isr-cache.md) — 결과 아래 지원사업 카드·기준표도 배포 때 함께 그린다.
export const revalidate = false;

export default async function Page() {
  const nextSteps = await loadCalcNextSteps("year-end-tax");
  const prevRules = {
    ...DEFAULT_CALC_RULES["health-insurance"],
    year: INSURANCE_PREV.year,
    health: INSURANCE_PREV.health,
    longTermOfHealth: INSURANCE_PREV.longTermOfHealth,
    pension: INSURANCE_PREV.pension,
  };
  return (
    <>
      <YearEndTaxCalculator prevRules={prevRules} nextSteps={nextSteps} />
      <CalcLookup lookup={buildCalcLookup("year-end-tax", null)} />
    </>
  );
}
