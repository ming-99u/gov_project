import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  findMemberByEmail,
  getProfile,
  toProfile,
  fetchEligibleCandidates,
  toEligibility,
  toProgramRecord,
} from "@/lib/db";
import {
  CONDITION_KEYS,
  incomeRatio,
  matchEligibility,
  type ConditionKey,
  type Profile,
} from "@/lib/eligibility";
import { VALID_REGIONS } from "@/lib/regions";

/** 쿼리스트링으로 넘어온 비로그인 사용자의 임시 프로필 */
function profileFromQuery(sp: URLSearchParams): Profile | null {
  if (!sp.has("household") && !sp.has("age") && !sp.has("income") && !sp.has("cond")) {
    return null;
  }
  const household = Math.min(Math.max(parseInt(sp.get("household") || "1", 10) || 1, 1), 15);
  const ageRaw = parseInt(sp.get("age") || "", 10);
  const incomeRaw = parseInt(sp.get("income") || "", 10);
  const region = sp.get("region");
  const conditions = (sp.get("cond") || "")
    .split(",")
    .filter((c): c is ConditionKey => (CONDITION_KEYS as readonly string[]).includes(c));

  return {
    householdSize: household,
    age: Number.isFinite(ageRaw) && ageRaw >= 0 && ageRaw <= 120 ? ageRaw : null,
    monthlyIncome: Number.isFinite(incomeRaw) && incomeRaw >= 0 ? incomeRaw : null,
    region: region && VALID_REGIONS.has(region) ? region : null,
    conditions,
  };
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);

  let profile = profileFromQuery(searchParams);

  // 쿼리로 안 왔으면 로그인 사용자의 저장된 프로필을 쓴다
  if (!profile) {
    const session = await auth();
    if (!session?.user?.email) {
      return NextResponse.json({ error: "프로필이 필요합니다" }, { status: 400 });
    }
    try {
      const member = await findMemberByEmail(session.user.email);
      if (!member) return NextResponse.json({ error: "Member not found" }, { status: 404 });
      profile = toProfile(await getProfile(member.id));
    } catch (err) {
      console.error("[api/match] 프로필 조회 실패", err);
      return NextResponse.json({ error: "프로필을 불러올 수 없습니다" }, { status: 500 });
    }
    if (!profile) return NextResponse.json({ error: "프로필이 없습니다" }, { status: 404 });
  }

  const ratio =
    profile.monthlyIncome !== null
      ? incomeRatio(profile.monthlyIncome, profile.householdSize)
      : null;

  try {
    const rows = await fetchEligibleCandidates({
      incomeRatio: ratio,
      age: profile.age,
      householdSize: profile.householdSize,
      region: profile.region,
      conditions: profile.conditions,
      limit: 200, // 다른 지역 사업을 거른 뒤에도 충분히 남도록
    });

    const results = rows
      .map((row) => {
        const eligibility = toEligibility(row);
        const match = matchEligibility(profile!, eligibility, { region: row.region });
        return {
          program: toProgramRecord(row),
          match,
          confidence: eligibility.confidence,
          basis: eligibility.basis ?? null,
        };
      })
      // 자격 미달·다른 시도 지방 사업 제외
      .filter((r) => r.match.verdict !== "unlikely")
      .sort((a, b) => b.match.score - a.match.score);

    return NextResponse.json({
      incomeRatio: ratio,
      counts: {
        likely: results.filter((r) => r.match.verdict === "likely").length,
        maybe: results.filter((r) => r.match.verdict === "maybe").length,
      },
      results,
    });
  } catch (err) {
    console.error("[api/match]", err);
    return NextResponse.json({ error: "매칭에 실패했습니다" }, { status: 500 });
  }
}
