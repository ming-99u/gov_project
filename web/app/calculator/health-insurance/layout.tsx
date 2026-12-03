import CalcGuide from "@/components/CalcGuide";
import { calcMetadata } from "@/lib/calc-meta";

// 제목·설명은 lib/calc-meta.ts, 아래 해설은 lib/calc-guides.ts
export const metadata = calcMetadata("health-insurance");

// 2026-12-03: 배포 때 만든 HTML 을 그대로 쓴다 — 5분 재생성이 요청 안에서 죽으면
// 이 화면이 500 으로 굳었다(docs/isr-cache.md). 관련 지원사업 카드는 배포 때 함께 읽는다.
export const revalidate = false;

export default function HealthInsuranceLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <CalcGuide slug="health-insurance" />
    </>
  );
}
