import { redirect } from "next/navigation";

/**
 * AI에게 물어보기 화면은 프론트에서 감췄다(2026-11-24).
 * `/api/chat`·`lib/chat.ts`·`ANTHROPIC_API_KEY` 등은 그대로 두고 화면만 내렸다.
 * 옛 링크·북마크는 홈으로 보낸다.
 */
export default function AskPage() {
  redirect("/");
}
