import { loadCalcRule } from "@/lib/calc-config";
import EarnedIncomeCalculator from "./EarnedIncomeCalculator";

// 근로장려금 기준(소득·재산·최대 지급액·감액률)은 Supabase curated_pages(kind='calc_rule')에서 읽는다.
// DB를 고치면 배포 없이 최대 5분 뒤 새 기준으로 계산된다 — 없으면 lib/calc-rules.ts 의 기본값.
export const revalidate = 300;

export default async function EarnedIncomePage() {
  const rules = await loadCalcRule("earned-income");
  return <EarnedIncomeCalculator rules={rules} />;
}
