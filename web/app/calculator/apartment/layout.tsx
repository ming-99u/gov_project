import { Metadata } from "next";

export const metadata: Metadata = {
  title: "청약 가점 계산기 2025 | 복지알리미",
  description:
    "무주택 기간·부양가족 수·청약통장 가입기간을 입력하면 청약 가점을 자동 계산합니다. 국민주택 1순위 청약 가점제 기준.",
  keywords: ["청약 가점 계산기", "청약 가점", "무주택 기간", "부양가족", "청약통장", "아파트 청약"],
  openGraph: {
    title: "청약 가점 계산기 2025",
    description: "내 청약 가점이 몇 점인지 바로 계산해보세요.",
    type: "website",
  },
};

export default function ApartmentLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
