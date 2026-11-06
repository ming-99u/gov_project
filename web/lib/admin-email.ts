/**
 * 운영자 이메일 판별 — 순수 함수만 (auth.ts 와 admin.ts 가 함께 쓰므로 순환 참조를 피해 따로 둔다).
 * 기본 운영자 계정(DEFAULT_ADMIN_EMAIL) + ADMIN_EMAILS (쉼표 구분, 서버 전용).
 * ADMIN_EMAILS 가 비어 있으면 NEXT_PUBLIC_CONTACT_EMAIL 도 운영자로 본다.
 */

/** 기본 운영자 계정 — DB members 에 이메일 가입으로 만들어 둔 계정. 환경변수가 없어도 이 계정은 운영자 */
export const DEFAULT_ADMIN_EMAIL = "admin@gmail.com";

export function adminEmails(): Set<string> {
  const raw = process.env.ADMIN_EMAILS || process.env.NEXT_PUBLIC_CONTACT_EMAIL || "";
  const set = new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
  set.add(DEFAULT_ADMIN_EMAIL);
  return set;
}

export function isAdminEmail(email: string | null | undefined): boolean {
  return !!email && adminEmails().has(email.toLowerCase());
}
