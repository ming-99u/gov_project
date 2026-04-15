import { Metadata } from "next";

export const metadata: Metadata = {
  title: "실업급여 계산기 2025 | 복지알리미",
  description:
    "월급·고용 기간·나이를 입력하면 구직급여(실업급여) 일액과 총 수령액, 수급 기간을 자동 계산합니다. 2025년 고용보험법 기준.",
  keywords: ["실업급여 계산기", "구직급여", "실업급여 조건", "실업급여 금액", "고용보험"],
  openGraph: {
    title: "실업급여 계산기 2025",
    description: "월급과 고용 기간만 입력하면 실업급여를 바로 계산합니다.",
    type: "website",
  },
};

export default function UnemploymentLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
