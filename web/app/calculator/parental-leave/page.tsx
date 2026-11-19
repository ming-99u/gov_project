import { loadCalcRule } from "@/lib/calc-config";
import ParentalLeaveCalculator from "./ParentalLeaveCalculator";

// 지급률·상·하한·최대 기간은 Supabase curated_pages(kind='calc_rule')에서 읽는다.
// DB를 고치면 배포 없이 최대 5분 뒤 새 수치로 계산된다 — 없으면 lib/calc-rules.ts 의 기본값.
export const revalidate = 300;

export default async function ParentalLeavePage() {
  const rules = await loadCalcRule("parental-leave");
  return <ParentalLeaveCalculator rules={rules} />;
}
