import CalcGuide from "@/components/CalcGuide";
import { calcMetadata } from "@/lib/calc-meta";

// 제목·설명은 lib/calc-meta.ts, 아래 해설은 lib/calc-guides.ts
export const metadata = calcMetadata("health-insurance");

// 관련 지원사업 카드는 5분마다 새로 (DB 조회도 5분 캐시)
export const revalidate = 300;

export default function HealthInsuranceLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <CalcGuide slug="health-insurance" />
    </>
  );
}
