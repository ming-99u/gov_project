import { Metadata } from "next";

export const metadata: Metadata = {
  // 이 레이아웃 아래 계산기 제목(lib/calc-meta.ts)에 " | 복지알리미" 를 붙인다.
  // 예전에는 문자열 제목만 두어 하위 계산기 title 에 브랜드가 빠졌다("퇴직금 계산기 2026 — …").
  title: { default: "계산기 모음", template: "%s | 복지알리미" },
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
