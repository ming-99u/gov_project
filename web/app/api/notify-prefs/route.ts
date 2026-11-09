import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { findMemberByEmail } from "@/lib/db-member";
import { db } from "@/lib/supabase";

export async function GET() {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const m = await findMemberByEmail(session.user.email);
    if (!m) return NextResponse.json({ error: "Member not found" }, { status: 404 });
    return NextResponse.json({
      email: m.email,
      emailNotify: m.email_notify ?? true,
    });
  } catch (err) {
    console.error("[api/notify-prefs GET]", err);
    return NextResponse.json({ error: "불러오지 못했습니다" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await req.json();
  try {
    const m = await findMemberByEmail(session.user.email);
    if (!m) return NextResponse.json({ error: "Member not found" }, { status: 404 });

    const { error } = await db()
      .from("members")
      .update({ email_notify: !!body.emailNotify })
      .eq("id", m.id);
    if (error) throw new Error(error.message);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/notify-prefs PUT]", err);
    return NextResponse.json({ error: "저장하지 못했습니다" }, { status: 500 });
  }
}
