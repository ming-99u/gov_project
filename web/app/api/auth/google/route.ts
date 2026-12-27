import { NextResponse } from "next/server";
import { signIn } from "@/lib/auth";
import { googleCredentials } from "@/lib/oauth-providers";
import { safeRedirect } from "@/lib/safe-url";

export const dynamic = "force-dynamic";

/**
 * GET /api/auth/google?next=/community — Google 로그인 시작 진입점.
 *
 * 실제 OAuth 흐름(state·PKCE·토큰 교환·세션 쿠키)은 기존 NextAuth Google
 * provider 가 소유한다. 콜백은 /api/auth/callback/google 이며, Google 콘솔의
 * 승인된 리디렉션 URI 에는 그 주소를 등록해야 한다:
 *   https://gov.mmiinngg.com/api/auth/callback/google
 * 별도 세션 쿠키를 만들면 커뮤니티·마이페이지가 보는 회원 신원과 갈라지므로
 * 여기서 새 인증 체계를 만들지 않는다.
 *
 * 키가 없으면 로그인 화면으로 돌려보내 "준비 중"을 보여준다. 공개 페이지는
 * 이 경로와 무관하게 그대로 열린다.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const next = safeRedirect(url.searchParams.get("next") ?? url.searchParams.get("callbackUrl"));

  if (!googleCredentials()) {
    const login = new URL("/auth/login", url.origin);
    login.searchParams.set("error", "google_not_configured");
    if (next !== "/") login.searchParams.set("callbackUrl", next);
    return NextResponse.redirect(login);
  }

  // Auth.js 서버 signIn — Google 인가 화면으로 리디렉션한다 (throw 로 동작).
  await signIn("google", { redirectTo: next });
}
