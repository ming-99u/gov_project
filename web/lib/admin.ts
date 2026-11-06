/**
 * 운영자 판별 — 관리 화면(/admin/*)과 관리 API 가 함께 쓴다. 이메일 규칙은 lib/admin-email.ts.
 */
import { auth } from "./auth";
import { isAdminEmail } from "./admin-email";

export { DEFAULT_ADMIN_EMAIL, adminEmails, isAdminEmail } from "./admin-email";

/** 현재 세션이 운영자면 이메일, 아니면 null */
export async function currentAdmin(): Promise<string | null> {
  const session = await auth();
  const email = session?.user?.email ?? null;
  return isAdminEmail(email) ? email : null;
}
