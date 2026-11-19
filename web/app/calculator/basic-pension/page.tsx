import { loadCalcRule } from "@/lib/calc-config";
import BasicPensionCalculator from "./BasicPensionCalculator";

// 기준연금액·선정기준액·소득환산율은 Supabase curated_pages(kind='calc_rule')에서 읽는다.
// DB를 고치면 배포 없이 최대 5분 뒤 새 기준으로 계산된다 — 없으면 lib/calc-rules.ts 의 기본값.
export const revalidate = 300;

export default async function BasicPensionPage() {
  const rules = await loadCalcRule("basic-pension");
  return <BasicPensionCalculator rules={rules} />;
}
