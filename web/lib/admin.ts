/**
 * 운영자 판별 — 관리 화면(/admin/*)과 관리 API 가 함께 쓴다.
 * ADMIN_EMAILS (쉼표 구분, 서버 전용) 에 있는 이메일로 로그인한 회원만 운영자.
 * 비어 있으면 NEXT_PUBLIC_CONTACT_EMAIL 하나를 운영자로 본다. 둘 다 없으면 아무도 운영자가 아니다 (안전 쪽).
 */
import { auth } from "./auth";

export function adminEmails(): Set<string> {
  const raw = process.env.ADMIN_EMAILS || process.env.NEXT_PUBLIC_CONTACT_EMAIL || "";
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function isAdminEmail(email: string | null | undefined): boolean {
  return !!email && adminEmails().has(email.toLowerCase());
}

/** 현재 세션이 운영자면 이메일, 아니면 null */
export async function currentAdmin(): Promise<string | null> {
  const session = await auth();
  const email = session?.user?.email ?? null;
  return isAdminEmail(email) ? email : null;
}
