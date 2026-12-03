import { loadCalcRule } from "@/lib/calc-config";
import { loadCalcNextSteps } from "@/lib/calc-next-steps";
import { buildCalcLookup } from "@/lib/calc-lookup";
import CalcLookup from "@/components/CalcLookup";
import HealthInsuranceCalculator from "./HealthInsuranceCalculator";

// 건강보험·장기요양·고용보험·국민연금 요율은 Supabase curated_pages(kind='calc_rule')에서 읽는다.
// DB를 고치면 다음 배포부터 새 요율로 계산된다 — 없으면 lib/calc-rules.ts 의 기본값.
// 결과 아래 '지금 접수 중인 지원사업·준비서류' 카드도 배포 때 함께 읽는다 (lib/calc-next-steps.ts).
// 기준표(lib/calc-lookup.ts)는 서버가 그려 첫 HTML 에 담는다 — JS 없는 AI 크롤러가 표를 읽는다.
// 2026-12-03: 시간 갱신(ISR)을 끄고 배포 때 만든 HTML 을 그대로 쓴다.
// 5분·30분 갱신이던 때 이 화면이 간헐 500 이었다 — 캐시가 지난 뒤의 재생성이 Workers 무료 CPU
// 10ms 를 넘겨 죽으면 Next 의 요청 간 중복제거 프로미스가 끝나지 않은 채 남고, 다음 요청이
// 그걸 기다리다 500("This promise was created by a request that has since ended")이 됐다.
// 내용 갱신은 매일 06:10 수집 뒤 재배포로 하고, 목록·후기는 화면이 /api 로 받아 덮는다.
// 경위·되돌리는 법: docs/isr-cache.md
export const revalidate = false;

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
