import { loadCalcNextSteps } from "@/lib/calc-next-steps";
import ApartmentCalculator from "./ApartmentCalculator";

// 청약 가점은 입력에 따라 바로 계산되고, 결과 아래 '지금 접수 중인 지원사업·준비서류' 카드는
// 5분마다 DB 에서 새로 읽는다 (lib/calc-next-steps.ts).
export const revalidate = 300;

export default async function ApartmentPage() {
  const nextSteps = await loadCalcNextSteps("apartment");
  return <ApartmentCalculator nextSteps={nextSteps} />;
}
