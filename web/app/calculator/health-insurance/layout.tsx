import { Metadata } from "next";

export const metadata: Metadata = {
  title: "건강보험료 계산기 2025 | 복지알리미",
  description:
    "월 보수를 입력하면 건강보험료·장기요양보험료·고용보험료 본인 부담분을 자동 계산합니다. 2025년 요율 기준.",
  keywords: ["건강보험료 계산기", "건강보험료 계산", "장기요양보험료", "고용보험료", "4대보험 계산기"],
  openGraph: {
    title: "건강보험료 계산기 2025",
    description: "월급으로 4대보험 본인 부담분을 바로 계산하세요.",
    type: "website",
  },
};

export default function HealthInsuranceLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
