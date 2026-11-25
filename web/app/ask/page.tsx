import { redirect } from "next/navigation";

/**
 * AI 상담은 없앴다 — 화면은 2026-11-24, `/api/chat`·`lib/chat.ts` 는 2026-11-25.
 * 옛 링크·북마크는 홈으로 보낸다.
 */
export default function AskPage() {
  redirect("/");
}
