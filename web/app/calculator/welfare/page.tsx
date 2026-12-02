import { loadCalcNextSteps } from "@/lib/calc-next-steps";
import { loadCalcRule } from "@/lib/calc-config";
import { buildCalcLookup } from "@/lib/calc-lookup";
import CalcLookup from "@/components/CalcLookup";
import CalculatorPage from "./WelfareCalculator";

// 진단 결과 아래 '지금 접수 중인 지원사업·준비서류' 카드는 5분마다 DB 에서 새로 읽는다 (lib/calc-next-steps.ts).
// 중위소득 표·보험료율은 Supabase curated_pages(kind='calc_rule', slug='welfare')에서 읽는다 — 없으면 lib/calc-rules.ts 기본값.
// 기준표(lib/calc-lookup.ts)는 서버가 그려 첫 HTML 에 담는다 — JS 없는 AI 크롤러가 표를 읽는다.
export const revalidate = 300;

export default async function WelfarePage() {
  const [nextSteps, rules] = await Promise.all([loadCalcNextSteps("welfare"), loadCalcRule("welfare")]);
  return (
    <>
      <CalculatorPage nextSteps={nextSteps} rules={rules} />
      <CalcLookup lookup={buildCalcLookup("welfare", rules)} />
    </>
  );
}
