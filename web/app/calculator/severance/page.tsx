import { loadCalcRule } from "@/lib/calc-config";
import { loadCalcNextSteps } from "@/lib/calc-next-steps";
import SeveranceCalculator from "./SeveranceCalculator";

// 화면에 쓰는 기준연도는 Supabase curated_pages(kind='calc_rule')에서 읽는다 — 없으면 lib/calc-rules.ts 의 기본값.
// (근속연수공제·세율표는 소득세법 개정 시 코드를 고쳐야 한다.)
// 결과 아래 '지금 접수 중인 지원사업·준비서류' 카드도 같은 주기(5분)로 읽는다 (lib/calc-next-steps.ts).
export const revalidate = 300;

export default async function Page() {
  const [rules, nextSteps] = await Promise.all([
    loadCalcRule("severance"),
    loadCalcNextSteps("severance"),
  ]);
  return <SeveranceCalculator rules={rules} nextSteps={nextSteps} />;
}
