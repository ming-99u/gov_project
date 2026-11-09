import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { findMemberByEmail } from "@/lib/db-member";
import { db } from "@/lib/supabase";

async function memberId(email: string) {
  const m = await findMemberByEmail(email);
  return m?.id ?? null;
}

/** 브라우저 구독 정보를 저장한다 */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const endpoint = typeof body.endpoint === "string" ? body.endpoint : null;
  const p256dh = body.keys?.p256dh;
  const authKey = body.keys?.auth;

  if (!endpoint || !p256dh || !authKey) {
    return NextResponse.json({ error: "구독 정보가 올바르지 않습니다" }, { status: 400 });
  }

  try {
    const id = await memberId(session.user.email);
    if (!id) return NextResponse.json({ error: "Member not found" }, { status: 404 });

    // 같은 브라우저가 다시 구독하면 endpoint 가 같으므로 갱신만 한다
    const { error } = await db()
      .from("push_subscriptions")
      .upsert(
        { member_id: id, endpoint, p256dh, auth: authKey },
        { onConflict: "endpoint" }
      );
    if (error) throw new Error(error.message);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/push/subscribe]", err);
    return NextResponse.json({ error: "구독에 실패했습니다" }, { status: 500 });
  }
}

/** 구독 해제 */
export async function DELETE(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const endpoint = searchParams.get("endpoint");
  if (!endpoint) {
    return NextResponse.json({ error: "endpoint 필요" }, { status: 400 });
  }

  try {
    await db().from("push_subscriptions").delete().eq("endpoint", endpoint);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/push/subscribe DELETE]", err);
    return NextResponse.json({ error: "해제에 실패했습니다" }, { status: 500 });
  }
}
