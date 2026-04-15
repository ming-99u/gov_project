import { Metadata } from "next";

export const metadata: Metadata = {
  title: "퇴직금 계산기 2025 | 복지알리미",
  description:
    "입사일·퇴사일·월 평균임금을 입력하면 퇴직금과 세후 실수령액을 자동 계산합니다. 2025년 근로기준법 기준.",
  keywords: ["퇴직금 계산기", "퇴직금 계산", "퇴직소득세", "평균임금", "근속연수"],
  openGraph: {
    title: "퇴직금 계산기 2025",
    description: "입사일·퇴사일만 입력하면 퇴직금이 바로 계산됩니다.",
    type: "website",
  },
};

export default function SeveranceLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
