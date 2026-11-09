/**
 * 회원 탈퇴 API (로그인 필요)
 *   DELETE { confirm: "탈퇴" } → 회원·맞춤 조건·찜·알림 설정·알림 기록·AI 이용 횟수 삭제
 * 지운 뒤 화면에서 signOut() 으로 로그인 쿠키를 지운다.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { deleteMember, findMemberByEmail } from "@/lib/db-member";

export const dynamic = "force-dynamic";

// 실수로 누르지 않게 확인 단어를 받는다 (화면 components/DeleteAccount.tsx 와 같은 값)
const CONFIRM_WORD = "탈퇴";

export async function DELETE(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "로그인이 필요해요" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (body?.confirm !== CONFIRM_WORD) {
    return NextResponse.json({ error: `확인 칸에 '${CONFIRM_WORD}'를 입력해 주세요` }, { status: 400 });
  }

  try {
    // 소셜 로그인은 이메일이 없을 수 있어 세션의 memberId 를 먼저 쓴다
    const fromSession = (session.user as { memberId?: string }).memberId;
    const memberId =
      fromSession || (session.user.email ? (await findMemberByEmail(session.user.email))?.id : null);
    if (!memberId) return NextResponse.json({ error: "회원 정보를 찾을 수 없어요" }, { status: 404 });

    await deleteMember(memberId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/account DELETE]", err);
    return NextResponse.json({ error: "탈퇴 처리 중 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요." }, { status: 500 });
  }
}
