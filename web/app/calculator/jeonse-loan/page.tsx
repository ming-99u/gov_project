import { loadCalcRule } from "@/lib/calc-config";
import JeonseLoanCalculator from "./JeonseLoanCalculator";

// 상품 조건·한도·금리 구간은 Supabase curated_pages(kind='calc_rule')에서 읽는다.
// DB를 고치면 배포 없이 최대 5분 뒤 새 금리로 계산된다 — 없으면 lib/calc-rules.ts 의 기본값.
export const revalidate = 300;

export default async function JeonseLoanPage() {
  const rules = await loadCalcRule("jeonse-loan");
  return <JeonseLoanCalculator rules={rules} />;
}
