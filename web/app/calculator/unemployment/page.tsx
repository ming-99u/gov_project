import { loadCalcRule } from "@/lib/calc-config";
import { loadCalcNextSteps } from "@/lib/calc-next-steps";
import UnemploymentCalculator from "./UnemploymentCalculator";

// 법정 수치(최저임금·상한·수급일수)는 Supabase curated_pages(kind='calc_rule')에서 읽는다.
// DB를 고치면 배포 없이 최대 5분 뒤 새 수치로 계산된다 — 없으면 lib/calc-rules.ts 의 기본값.
// 결과 아래 '지금 접수 중인 지원사업·준비서류' 카드도 같은 주기(5분)로 읽는다 (lib/calc-next-steps.ts).
export const revalidate = 300;

export default async function Page() {
  const [rules, nextSteps] = await Promise.all([
    loadCalcRule("unemployment"),
    loadCalcNextSteps("unemployment"),
  ]);
  return <UnemploymentCalculator rules={rules} nextSteps={nextSteps} />;
}
