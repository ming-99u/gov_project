import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  findMemberByEmail,
  getAlertSetting,
  upsertAlertSetting,
  deleteAlertSetting,
} from "@/lib/db";

/** 세션 이메일로 members.id 조회 */
async function getMemberId(email: string): Promise<string | null> {
  const member = await findMemberByEmail(email);
  return member?.id ?? null;
}

// 알림 설정 조회
export async function GET() {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const memberId = await getMemberId(session.user.email);
    if (!memberId) return NextResponse.json({ setting: null });

    const row = await getAlertSetting(memberId);
    if (!row) return NextResponse.json({ setting: null });

    return NextResponse.json({
      setting: {
        id: row.id,
        categories: row.category_filter ?? [],
        keywords: row.keyword_filter ?? "",
        minAmount: row.min_amount ?? 0,
        emailOn: row.email_receive ?? true,
        smsOn: row.sms_receive ?? false,
      },
    });
  } catch (err) {
    console.error("[api/alert GET]", err);
    return NextResponse.json({ error: "설정을 불러올 수 없습니다" }, { status: 500 });
  }
}

// 알림 설정 저장/수정
export async function PUT(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();

  try {
    const memberId = await getMemberId(session.user.email);
    if (!memberId) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }

    await upsertAlertSetting(memberId, {
      categories: body.categories || [],
      keywords: body.keywords || "",
      minAmount: body.minAmount || 0,
      emailOn: body.emailOn ?? true,
      smsOn: body.smsOn ?? false,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/alert PUT]", err);
    return NextResponse.json({ error: "설정을 저장할 수 없습니다" }, { status: 500 });
  }
}

// 알림 설정 삭제
export async function DELETE() {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const memberId = await getMemberId(session.user.email);
    if (!memberId) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }

    const row = await getAlertSetting(memberId);
    if (!row) {
      return NextResponse.json({ error: "설정을 찾을 수 없습니다" }, { status: 404 });
    }

    await deleteAlertSetting(row.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/alert DELETE]", err);
    return NextResponse.json({ error: "설정을 삭제할 수 없습니다" }, { status: 500 });
  }
}
