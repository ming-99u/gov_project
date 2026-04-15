import { Metadata } from "next";

export const metadata: Metadata = {
  title: "복지 자격 진단 | 복지알리미",
  description:
    "소득·가구원 수를 입력하면 기준 중위소득 대비 몇 %에 해당하는지 계산하고, 받을 수 있는 정부 지원사업을 자동으로 찾아드립니다. 원천징수영수증·건강보험료로도 계산 가능.",
  keywords: [
    "중위소득 계산기",
    "기준 중위소득",
    "정부지원 자격 확인",
    "복지 혜택 계산기",
    "원천징수영수증 소득 계산",
    "건강보험료 소득분위",
  ],
  openGraph: {
    title: "복지 자격 진단 — 중위소득 계산기",
    description: "내 소득으로 받을 수 있는 정부 지원사업을 1분 안에 확인하세요.",
    type: "website",
  },
};

export default function WelfareCalculatorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
