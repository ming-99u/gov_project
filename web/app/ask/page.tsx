import type { Metadata } from "next";
import AskClient from "./AskClient";

export const metadata: Metadata = {
  title: "AI에게 물어보기",
  description: "내 상황을 말하면 받을 수 있는 정부지원사업을 찾아 알려드려요. 복지알리미 회원 전용 AI 상담.",
  robots: { index: false, follow: true }, // 회원 전용 화면
};

export default function AskPage() {
  return <AskClient />;
}
