import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { findMemberByEmail, getProfile, upsertProfile } from "@/lib/db";
import { CONDITION_KEYS, type ConditionKey } from "@/lib/eligibility";
import { VALID_REGIONS } from "@/lib/regions";

async function memberId(email: string) {
  const m = await findMemberByEmail(email);
  return m?.id ?? null;
}

export async function GET() {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const id = await memberId(session.user.email);
    if (!id) return NextResponse.json({ profile: null });
    const row = await getProfile(id);
    if (!row) return NextResponse.json({ profile: null });

    return NextResponse.json({
      profile: {
        householdSize: row.household_size ?? 1,
        birthYear: row.birth_year,
        monthlyIncome: row.monthly_income,
        region: row.region,
        district: row.district,
        conditions: row.conditions ?? [],
      },
    });
  } catch (err) {
    console.error("[api/profile GET]", err);
    return NextResponse.json({ error: "프로필을 불러올 수 없습니다" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();

  // 입력 검증 — 자격 판정의 근거가 되는 값이라 범위를 엄격히 본다
  const householdSize = Math.min(Math.max(Number(body.householdSize) || 1, 1), 15);

  const rawYear = body.birthYear === null || body.birthYear === "" ? null : Number(body.birthYear);
  const nowYear = new Date().getFullYear();
  const birthYear =
    rawYear && rawYear >= nowYear - 120 && rawYear <= nowYear ? rawYear : null;

  const rawIncome =
    body.monthlyIncome === null || body.monthlyIncome === "" ? null : Number(body.monthlyIncome);
  const monthlyIncome =
    rawIncome !== null && rawIncome >= 0 && rawIncome < 100_000_000 ? Math.round(rawIncome) : null;

  const region = body.region && VALID_REGIONS.has(body.region) ? body.region : null;
  const district = region && typeof body.district === "string" ? body.district.slice(0, 40) : null;

  const conditions: ConditionKey[] = Array.isArray(body.conditions)
    ? body.conditions.filter((c: string): c is ConditionKey =>
        (CONDITION_KEYS as readonly string[]).includes(c)
      )
    : [];

  try {
    const id = await memberId(session.user.email);
    if (!id) return NextResponse.json({ error: "Member not found" }, { status: 404 });

    await upsertProfile(id, {
      householdSize,
      birthYear,
      monthlyIncome,
      region,
      district,
      conditions,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/profile PUT]", err);
    return NextResponse.json({ error: "프로필을 저장할 수 없습니다" }, { status: 500 });
  }
}
