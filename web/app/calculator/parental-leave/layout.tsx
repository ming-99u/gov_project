import { Metadata } from "next";

export const metadata: Metadata = {
  title: "육아휴직 급여 계산기 2025 | 복지알리미",
  description:
    "통상임금을 입력하면 육아휴직 기간별 급여 상·하한과 총 수령액을 자동 계산합니다. 2025년 고용보험법 기준.",
  keywords: ["육아휴직 급여 계산기", "육아휴직 급여", "육아휴직 상한", "부모육아휴직", "고용보험 육아휴직"],
  openGraph: {
    title: "육아휴직 급여 계산기 2025",
    description: "통상임금만 입력하면 육아휴직 급여를 바로 계산합니다.",
    type: "website",
  },
};

export default function ParentalLeaveLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
