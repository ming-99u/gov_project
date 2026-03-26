import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { fetchRecords, createAirtable, escapeAirtableString } from "@/lib/airtable";

export async function POST(req: NextRequest) {
  const { email, name, password, phone } = await req.json();

  if (!email || !name || !password) {
    return NextResponse.json(
      { error: "이메일, 이름, 비밀번호는 필수입니다" },
      { status: 400 }
    );
  }

  // 이메일 형식 검증
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return NextResponse.json({ error: "올바른 이메일 형식이 아닙니다" }, { status: 400 });
  }

  // 비밀번호 최소 길이 검증
  if (password.length < 8) {
    return NextResponse.json(
      { error: "비밀번호는 8자 이상이어야 합니다" },
      { status: 400 }
    );
  }

  // 중복 이메일 체크
  const existing = await fetchRecords("Members", `{이메일}='${escapeAirtableString(email)}'`);
  if (existing.length) {
    return NextResponse.json({ error: "이미 가입된 이메일입니다" }, { status: 409 });
  }

  // 비밀번호 해시
  const hash = await bcrypt.hash(password, 12);

  // 회원 생성
  await createAirtable("Members", {
    이메일: email,
    이름: name,
    전화번호: phone || null,
    비밀번호해시: hash,
    소셜공급자: "email",
    이메일알림: true,
    SMS알림: !!phone,
    활성상태: true,
  });

  return NextResponse.json({ ok: true }, { status: 201 });
}
