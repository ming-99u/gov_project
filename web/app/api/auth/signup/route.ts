import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { findMemberByEmail, createMember } from "@/lib/db";

export async function POST(req: NextRequest) {
  const { email, name, password, phone } = await req.json();

  if (!email || !name || !password) {
    return NextResponse.json(
      { error: "이메일, 이름, 비밀번호는 필수입니다" },
      { status: 400 }
    );
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return NextResponse.json({ error: "올바른 이메일 형식이 아닙니다" }, { status: 400 });
  }

  if (password.length < 8) {
    return NextResponse.json(
      { error: "비밀번호는 8자 이상이어야 합니다" },
      { status: 400 }
    );
  }

  try {
    const existing = await findMemberByEmail(email);
    if (existing) {
      return NextResponse.json({ error: "이미 가입된 이메일입니다" }, { status: 409 });
    }

    const hash = await bcrypt.hash(password, 12);

    await createMember({
      email,
      name,
      phone: phone || null,
      passwordHash: hash,
      socialProvider: "email",
    });

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    console.error("[api/auth/signup]", err);
    return NextResponse.json({ error: "회원가입에 실패했습니다" }, { status: 500 });
  }
}
