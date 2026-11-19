import { loadCalcRule } from "@/lib/calc-config";
import SeveranceCalculator from "./SeveranceCalculator";

// 화면에 쓰는 기준연도는 Supabase curated_pages(kind='calc_rule')에서 읽는다 — 없으면 lib/calc-rules.ts 의 기본값.
// (근속연수공제·세율표는 소득세법 개정 시 코드를 고쳐야 한다.)
export const revalidate = 300;

export default async function SeverancePage() {
  const rules = await loadCalcRule("severance");
  return <SeveranceCalculator rules={rules} />;
}
