import { NextRequest, NextResponse } from "next/server";
import { fetchMatchPool, toEligibility, toProgramRecord, type ProgramRecord } from "@/lib/db";
import { currentMember } from "@/lib/current-member";
import { getProfile, toProfile } from "@/lib/db-member";
import {
  CONDITION_KEYS,
  incomeRatio,
  matchEligibility,
  type ConditionKey,
  type Confidence,
  type MatchResult,
  type Profile,
} from "@/lib/eligibility";
import { normalizeSido } from "@/lib/regions";

/** 판정 하나가 화면에 필요한 만큼만 — 카드가 받는 모양 (components/MatchCard.tsx) */
interface MatchItem {
  program: ProgramRecord;
  match: MatchResult;
  confidence: Confidence;
  basis: string | null;
}

/** 제외된 사업 — 이름과 이유를 함께 보여 준다. 이유 없이 사라지는 사업은 없다 */
interface ExcludedItem {
  id: string;
  slug: string | null;
  name: string;
  category: string | null;
  region: string | null;
  district: string | null;
  reason: string;
  reasons: string[];
}

/** 쿼리스트링으로 넘어온 비로그인 사용자의 임시 프로필 */
function profileFromQuery(sp: URLSearchParams): Profile | null {
  if (!sp.has("household") && !sp.has("age") && !sp.has("income") && !sp.has("cond") && !sp.has("district")) {
    return null;
  }
  const household = Math.min(Math.max(parseInt(sp.get("household") || "1", 10) || 1, 1), 15);
  // 생년월일이 원래 값. 예전에 공유된 ?age=34 링크도 깨지지 않게 받아 준다
  const birthParam = sp.get("birth");
  const birthDate = birthParam && /^\d{4}-\d{2}-\d{2}$/.test(birthParam) ? birthParam : legacyAgeToBirthDate(sp.get("age"));
  const incomeRaw = parseInt(sp.get("income") || "", 10);
  const regionRaw = sp.get("region");
  const region = regionRaw ? normalizeSido(regionRaw) : null;
  // 시군구는 시도가 있을 때만 의미가 있다 (폼도 시도를 고른 뒤에 보여 준다)
  const districtRaw = (sp.get("district") || "").trim();
  const district = region && districtRaw ? districtRaw.slice(0, 20) : null;
  const conditions = (sp.get("cond") || "")
    .split(",")
    .filter((c): c is ConditionKey => (CONDITION_KEYS as readonly string[]).includes(c));

  return {
    householdSize: household,
    birthDate,
    monthlyIncome: Number.isFinite(incomeRaw) && incomeRaw >= 0 ? incomeRaw : null,
    region,
    district,
    conditions,
  };
}

/**
 * 옛 `?age=34` 링크 보정 — 만 34세가 되는 생년월일 하나를 만들어 준다.
 * 1월 1일로 두면 올해 생일이 이미 지난 셈이라 만 나이·연 나이가 둘 다 34 가 된다.
 */
function legacyAgeToBirthDate(raw: string | null): string | null {
  const age = parseInt(raw || "", 10);
  if (!Number.isFinite(age) || age < 0 || age > 120) return null;
  return `${new Date().getFullYear() - age}-01-01`;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);

  let profile = profileFromQuery(searchParams);

  // 쿼리로 안 왔으면 로그인 사용자의 저장된 프로필을 쓴다
  if (!profile) {
    try {
      // 회원 신원은 lib/current-member 가 푼다 (이메일 없는 소셜 계정 포함)
      const member = await currentMember();
      if (!member) return NextResponse.json({ error: "프로필이 필요합니다" }, { status: 400 });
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
    // 하드 필터 없이 받아 온다 — SQL 에서 걸러 버리면 '왜 안 보이는지'를 말할 수 없다 (lib/db.ts)
    const rows = await fetchMatchPool();

    const judged: MatchItem[] = rows.map((row) => {
      const eligibility = toEligibility(row);
      const match = matchEligibility(profile!, eligibility, { region: row.region, district: row.district });
      return {
        program: toProgramRecord(row),
        match,
        confidence: eligibility.confidence,
        basis: eligibility.basis ?? null,
      };
    });

    // 자격 미달·다른 지역 사업도 버리지 않고 이유와 함께 돌려준다 (화면 접이식 목록)
    const excluded: ExcludedItem[] = judged
      .filter((r) => r.match.verdict === "unlikely")
      .map((r) => ({
        id: r.program.id,
        slug: r.program.fields.슬러그 ?? null,
        name: r.program.fields.사업명,
        category: r.program.fields.카테고리 || null,
        region: r.program.fields.시도 ?? null,
        district: r.program.fields.시군구 || null,
        reason: r.match.failed[0] ?? "자격 요건 확인 필요",
        reasons: r.match.failed,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "ko"));

    const results = judged
      .filter((r) => r.match.verdict !== "unlikely")
      .sort((a, b) => b.match.score - a.match.score);

    return NextResponse.json({
      incomeRatio: ratio,
      counts: {
        likely: results.filter((r) => r.match.verdict === "likely").length,
        maybe: results.filter((r) => r.match.verdict === "maybe").length,
        excluded: excluded.length,
        maybeKinds: {
          no_data: results.filter((r) => r.match.checkKind === "no_data").length,
          need_input: results.filter((r) => r.match.checkKind === "need_input").length,
          needs_check: results.filter((r) => r.match.checkKind === "needs_check").length,
        },
      },
      results,
      excluded,
    });
  } catch (err) {
    console.error("[api/match]", err);
    return NextResponse.json({ error: "매칭에 실패했습니다" }, { status: 500 });
  }
}
