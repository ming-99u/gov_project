/**
 * 알림 받는 방법 — 이메일 수신 여부(members.email_notify).
 * 회원 신원은 lib/current-member 가 푼다 (이메일 없는 소셜 계정도 401 이 아니게).
 */
import { NextRequest, NextResponse } from "next/server";
import { currentMember } from "@/lib/current-member";
import { db } from "@/lib/supabase";

export async function GET() {
  try {
    const member = await currentMember();
    if (!member) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    return NextResponse.json({
      email: member.email || null,
      emailNotify: member.email_notify ?? true,
    });
  } catch (err) {
    console.error("[api/notify-prefs GET]", err);
    return NextResponse.json({ error: "불러오지 못했습니다" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const member = await currentMember();
    if (!member) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const { error } = await db()
      .from("members")
      .update({ email_notify: !!body.emailNotify })
      .eq("id", member.id);
    if (error) throw new Error(error.message);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/notify-prefs PUT]", err);
    return NextResponse.json({ error: "저장하지 못했습니다" }, { status: 500 });
  }
}
