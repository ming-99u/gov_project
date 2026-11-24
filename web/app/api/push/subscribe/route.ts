/**
 * 브라우저 웹푸시 구독 — 저장(POST)·해제(DELETE).
 * 회원 신원은 lib/current-member 가 푼다 (이메일 없는 소셜 계정도 구독할 수 있게).
 */
import { NextRequest, NextResponse } from "next/server";
import { currentMember } from "@/lib/current-member";
import { db } from "@/lib/supabase";

/** 브라우저 구독 정보를 저장한다 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const endpoint = typeof body.endpoint === "string" ? body.endpoint : null;
  const p256dh = body.keys?.p256dh;
  const authKey = body.keys?.auth;

  if (!endpoint || !p256dh || !authKey) {
    return NextResponse.json({ error: "구독 정보가 올바르지 않습니다" }, { status: 400 });
  }

  try {
    const member = await currentMember();
    if (!member) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    // 같은 브라우저가 다시 구독하면 endpoint 가 같으므로 그 행을 지금 회원 것으로 갱신한다
    // (기기에서 계정을 바꿔 로그인한 경우 이전 회원의 구독이 남아 있으면 안 된다)
    const { error } = await db()
      .from("push_subscriptions")
      .upsert(
        { member_id: member.id, endpoint, p256dh, auth: authKey },
        { onConflict: "endpoint" }
      );
    if (error) throw new Error(error.message);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/push/subscribe]", err);
    return NextResponse.json({ error: "구독에 실패했습니다" }, { status: 500 });
  }
}

/** 구독 해제 — **본인 구독만** 지운다 (endpoint 만으로 지우면 남의 구독을 끊을 수 있다) */
export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const endpoint = searchParams.get("endpoint");
  if (!endpoint) {
    return NextResponse.json({ error: "endpoint 필요" }, { status: 400 });
  }

  try {
    const member = await currentMember();
    if (!member) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { error } = await db()
      .from("push_subscriptions")
      .delete()
      .eq("endpoint", endpoint)
      .eq("member_id", member.id);
    if (error) throw new Error(error.message);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/push/subscribe DELETE]", err);
    return NextResponse.json({ error: "해제에 실패했습니다" }, { status: 500 });
  }
}
