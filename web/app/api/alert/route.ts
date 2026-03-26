import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  fetchAirtable,
  fetchRecords,
  updateAirtable,
  createAirtable,
  deleteAirtable,
  escapeAirtableString,
} from "@/lib/airtable";

/** 세션 이메일로 Members 레코드 ID 조회 */
async function getMemberId(email: string): Promise<string | null> {
  const members = await fetchRecords("Members", `{이메일}='${escapeAirtableString(email)}'`);
  return members.length ? members[0].id : null;
}

/** 멤버 ID로 AlertSettings 레코드 조회 */
async function getAlertSettingByMember(memberId: string) {
  const data = await fetchAirtable("AlertSettings", {
    filter: `FIND('${memberId}', ARRAYJOIN({연결_회원}, ','))`,
  });
  return data.records;
}

// 알림 설정 조회
export async function GET() {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const memberId = await getMemberId(session.user.email);
  if (!memberId) {
    return NextResponse.json({ setting: null });
  }

  const records = await getAlertSettingByMember(memberId);
  if (!records.length) {
    return NextResponse.json({ setting: null });
  }

  const sf = records[0].fields as Record<string, unknown>;
  return NextResponse.json({
    setting: {
      id: records[0].id,
      categories: sf.카테고리_필터 || [],
      keywords: sf.키워드_필터 || "",
      minAmount: sf.최소금액 || 0,
      emailOn: sf.이메일수신 ?? true,
      smsOn: sf.SMS수신 ?? false,
    },
  });
}

// 알림 설정 저장/수정
export async function PUT(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();

  const memberId = await getMemberId(session.user.email);
  if (!memberId) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  const fields = {
    연결_회원: [memberId],
    카테고리_필터: body.categories || [],
    키워드_필터: body.keywords || "",
    최소금액: body.minAmount || 0,
    이메일수신: body.emailOn ?? true,
    SMS수신: body.smsOn ?? false,
    활성상태: true,
  };

  const existing = await getAlertSettingByMember(memberId);
  if (existing.length) {
    await updateAirtable("AlertSettings", existing[0].id, fields);
  } else {
    await createAirtable("AlertSettings", fields);
  }

  return NextResponse.json({ ok: true });
}

// 알림 설정 삭제
export async function DELETE() {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const memberId = await getMemberId(session.user.email);
  if (!memberId) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  const existing = await getAlertSettingByMember(memberId);
  if (!existing.length) {
    return NextResponse.json({ error: "설정을 찾을 수 없습니다" }, { status: 404 });
  }

  await deleteAirtable("AlertSettings", existing[0].id);
  return NextResponse.json({ ok: true });
}
