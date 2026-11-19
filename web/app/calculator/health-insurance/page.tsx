import { loadCalcRule } from "@/lib/calc-config";
import HealthInsuranceCalculator from "./HealthInsuranceCalculator";

// 건강보험·장기요양·고용보험·국민연금 요율은 Supabase curated_pages(kind='calc_rule')에서 읽는다.
// DB를 고치면 배포 없이 최대 5분 뒤 새 요율로 계산된다 — 없으면 lib/calc-rules.ts 의 기본값.
export const revalidate = 300;

export default async function HealthInsurancePage() {
  const rules = await loadCalcRule("health-insurance");
  return <HealthInsuranceCalculator rules={rules} />;
}
