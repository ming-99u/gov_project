import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { findMemberByEmail, getProfile, upsertProfile } from "@/lib/db-member";
import { CONDITION_KEYS, hasSensitive, withoutSensitive, type ConditionKey } from "@/lib/eligibility";
import { normalizeSido } from "@/lib/regions";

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
        birthDate: row.birth_date,
        monthlyIncome: row.monthly_income,
        region: row.region,
        district: row.district,
        conditions: row.conditions ?? [],
        sensitiveConsent: !!row.sensitive_consent_at,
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

  // 생년월일 'YYYY-MM-DD' — 달력에 없는 날(2월 30일)과 미래·120년 초과를 거른다
  const birthDate = (() => {
    const raw = typeof body.birthDate === "string" ? body.birthDate.trim() : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
    const d = new Date(`${raw}T00:00:00Z`);
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw) return null;
    const now = new Date();
    const oldest = new Date(Date.UTC(now.getUTCFullYear() - 120, now.getUTCMonth(), now.getUTCDate()));
    return d > now || d < oldest ? null : raw;
  })();

  const rawIncome =
    body.monthlyIncome === null || body.monthlyIncome === "" ? null : Number(body.monthlyIncome);
  const monthlyIncome =
    rawIncome !== null && rawIncome >= 0 && rawIncome < 100_000_000 ? Math.round(rawIncome) : null;

  const region = typeof body.region === "string" ? normalizeSido(body.region) : null;
  const district = region && typeof body.district === "string" ? body.district.slice(0, 40) : null;

  const requested: ConditionKey[] = Array.isArray(body.conditions)
    ? body.conditions.filter((c: string): c is ConditionKey =>
        (CONDITION_KEYS as readonly string[]).includes(c)
      )
    : [];
  // 건강 관련 조건(민감정보)은 별도 동의가 있을 때만 저장하고, 동의 시각을 남긴다
  const consent = body.sensitiveConsent === true;
  const conditions = consent ? requested : withoutSensitive(requested);
  const sensitiveConsentAt = consent && hasSensitive(conditions) ? new Date().toISOString() : null;

  try {
    const id = await memberId(session.user.email);
    if (!id) return NextResponse.json({ error: "Member not found" }, { status: 404 });

    await upsertProfile(id, {
      householdSize,
      birthDate,
      monthlyIncome,
      region,
      district,
      conditions,
      sensitiveConsentAt,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/profile PUT]", err);
    return NextResponse.json({ error: "프로필을 저장할 수 없습니다" }, { status: 500 });
  }
}
