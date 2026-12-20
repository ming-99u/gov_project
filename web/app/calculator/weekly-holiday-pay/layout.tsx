import CalcGuide from "@/components/CalcGuide";
import { calcMetadata } from "@/lib/calc-meta";

// 제목·설명은 lib/calc-meta.ts, 아래 해설은 lib/calc-guides.ts
export const metadata = calcMetadata("weekly-holiday-pay");

// 배포 때 만든 HTML 을 그대로 쓴다 (docs/isr-cache.md).
export const revalidate = false;

export default function WeeklyHolidayPayLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <CalcGuide slug="weekly-holiday-pay" />
    </>
  );
}
