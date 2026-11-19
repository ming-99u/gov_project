import { loadCalcNextSteps } from "@/lib/calc-next-steps";
import CalculatorPage from "./WelfareCalculator";

// 진단 결과 아래 '지금 접수 중인 지원사업·준비서류' 카드는 5분마다 DB 에서 새로 읽는다 (lib/calc-next-steps.ts).
// 중위소득 기준·지원사업 요약은 lib/calculator-data.ts 의 정적 값이다.
export const revalidate = 300;

export default async function WelfarePage() {
  const nextSteps = await loadCalcNextSteps("welfare");
  return <CalculatorPage nextSteps={nextSteps} />;
}
