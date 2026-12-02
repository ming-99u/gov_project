import { loadCalcRule } from "@/lib/calc-config";
import { loadCalcNextSteps } from "@/lib/calc-next-steps";
import { buildCalcLookup } from "@/lib/calc-lookup";
import CalcLookup from "@/components/CalcLookup";
import HealthInsuranceCalculator from "./HealthInsuranceCalculator";

// 건강보험·장기요양·고용보험·국민연금 요율은 Supabase curated_pages(kind='calc_rule')에서 읽는다.
// DB를 고치면 배포 없이 최대 5분 뒤 새 요율로 계산된다 — 없으면 lib/calc-rules.ts 의 기본값.
// 결과 아래 '지금 접수 중인 지원사업·준비서류' 카드도 같은 주기(5분)로 읽는다 (lib/calc-next-steps.ts).
// 기준표(lib/calc-lookup.ts)는 서버가 그려 첫 HTML 에 담는다 — JS 없는 AI 크롤러가 표를 읽는다.
export const revalidate = 300;

export default async function Page() {
  const [rules, nextSteps] = await Promise.all([
    loadCalcRule("health-insurance"),
    loadCalcNextSteps("health-insurance"),
  ]);
  return (
    <>
      <HealthInsuranceCalculator rules={rules} nextSteps={nextSteps} />
      <CalcLookup lookup={buildCalcLookup("health-insurance", rules)} />
    </>
  );
}
