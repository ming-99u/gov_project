import { loadCalcNextSteps } from "@/lib/calc-next-steps";
import { buildCalcLookup } from "@/lib/calc-lookup";
import CalcLookup from "@/components/CalcLookup";
import ApartmentCalculator from "./ApartmentCalculator";

// 청약 가점은 입력에 따라 바로 계산되고, 결과 아래 '지금 접수 중인 지원사업·준비서류' 카드는
// 5분마다 DB 에서 새로 읽는다 (lib/calc-next-steps.ts).
// 기준표(lib/calc-lookup.ts)는 서버가 그려 첫 HTML 에 담는다 — JS 없는 AI 크롤러가 표를 읽는다.
export const revalidate = 300;

export default async function ApartmentPage() {
  const nextSteps = await loadCalcNextSteps("apartment");
  return (
    <>
      <ApartmentCalculator nextSteps={nextSteps} />
      <CalcLookup lookup={buildCalcLookup("apartment", {})} />
    </>
  );
}
