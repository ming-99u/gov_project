import { Metadata } from "next";

export const metadata: Metadata = {
  title: "계산기 모음 | 복지알리미",
  description:
    "퇴직금, 실업급여, 청약 가점, 건강보험료, 육아휴직 급여, 복지 자격 진단까지 — 생활에 필요한 계산기를 한곳에서 이용하세요.",
};

export default function CalculatorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
