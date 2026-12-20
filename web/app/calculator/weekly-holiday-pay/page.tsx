import { loadCalcRule } from "@/lib/calc-config";
import { loadCalcNextSteps } from "@/lib/calc-next-steps";
import { buildCalcLookup } from "@/lib/calc-lookup";
import CalcLookup from "@/components/CalcLookup";
import WeeklyHolidayPayCalculator from "./WeeklyHolidayPayCalculator";

// 최저임금은 실업급여 계산기와 같은 DB 규칙('unemployment'), 4대 보험 요율은 'health-insurance' 를 쓴다.
// 2026-12-20 추가. 계산식은 lib/calc-pay.ts, 해설은 lib/calc-guides.ts.
// 다른 계산기처럼 배포 때 만든 HTML 을 그대로 쓴다(docs/isr-cache.md) — 결과 아래 지원사업 카드·기준표도 배포 때 함께 그린다.
export const revalidate = false;

export default async function Page() {
  const [wage, insurance, nextSteps] = await Promise.all([
    loadCalcRule("unemployment"),
    loadCalcRule("health-insurance"),
    loadCalcNextSteps("weekly-holiday-pay"),
  ]);
  return (
    <>
      <WeeklyHolidayPayCalculator minWage={wage.minWageHourly} year={wage.year} insurance={insurance} nextSteps={nextSteps} />
      <CalcLookup lookup={buildCalcLookup("weekly-holiday-pay", wage)} />
    </>
  );
}
