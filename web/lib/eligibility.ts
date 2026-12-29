/**
 * 자격 판정 모델 — 사이트 전체가 공유하는 단일 진실
 *
 * 정부 복지사업의 자격 요건은 사이트마다 흩어져 있고 표현도 제각각이다.
 * 여기서 그 요건을 하나의 구조로 정규화하고, 사용자 프로필과 대조한다.
 *
 * 설계 원칙 — 확실하지 않은 것을 확실한 척하지 않는다.
 * 원문에서 추출한 조건은 불완전하므로 판정 결과는 항상 confidence를 달고,
 * UI는 "받을 수 있다"가 아니라 "해당할 가능성이 높다"로 말한다.
 */

import { normalizeSido } from "./regions";
import { districtMatches, isSidoWide } from "./sigungu";
import { ageVerdict } from "./age";
import {
  BASE_MONTHLY_INCOME,
  BENEFIT_THRESHOLDS,
  HOUSEHOLD_INCREMENT,
  MEDIAN_INCOME_YEAR,
  baseIncomeFor,
  incomeRatio,
} from "./median-income";

// ── 기준 중위소득 (월, 원) ──────────────────────────────────
// 단일 출처는 lib/median-income.ts — 계산기 법정 수치(calc_rule 'welfare')가 같은 값을 덮어쓸 수 있다.
// 여기서는 사이트 전체(자격 판정·상세 중위소득 표·가이드)가 쓰던 이름 그대로 다시 내보낸다.
export { BASE_MONTHLY_INCOME, BENEFIT_THRESHOLDS, HOUSEHOLD_INCREMENT, baseIncomeFor, incomeRatio };

/** 자격 판정·화면이 쓰는 기준 연도 (기준 중위소득 고시 연도) */
export const YEAR = MEDIAN_INCOME_YEAR;

// ── 건강보험료 역산 ───────────────────────────────────────
// 2026년: 건강보험료율 7.19%(근로자 절반 3.595%), 장기요양 = 건강보험료 × 13.14% — lib/calc-rules.ts 와 같은 값
export const HEALTH_INSURANCE_WORKER_RATE = 0.03595;
export const LONG_TERM_CARE_RATE = 0.1314;

// ── 조건 축 ───────────────────────────────────────────────

/**
 * 가구·개인 상태 조건.
 * 사용자가 "예/아니오"로 답할 수 있는 것만 넣는다 —
 * 답하기 어려운 조건은 자격 판정이 아니라 안내 문구로 처리한다.
 */
export const CONDITION_KEYS = [
  "noHome",         // 무주택
  "pregnant",       // 임신·출산
  "singleParent",   // 한부모
  "multiChild",     // 다자녀 (2명 이상)
  "disabled",       // 장애인
  "newlywed",       // 신혼부부 (혼인 7년 이내)
  "student",        // 재학생 (대학·대학원)
  "worker",         // 재직 중
  "jobSeeker",      // 구직 중
  "startup",        // 창업 준비·초기
  "senior",         // 만 65세 이상
  "veteran",        // 국가보훈대상자
  "multicultural",  // 다문화·북한이탈주민
  "basicRecipient", // 기초생활수급자
  "nearPoor",       // 차상위계층
  "foreigner",      // 외국인·귀화자 (사회통합프로그램처럼 외국인만 대상인 사업을 내국인에게 보이지 않게)
  "business",       // 기업·사업자 (벤처확인·입주기업 모집처럼 개인이 아닌 기업 대상 사업)
] as const;

export type ConditionKey = (typeof CONDITION_KEYS)[number];

export const CONDITION_LABELS: Record<ConditionKey, string> = {
  noHome: "무주택",
  pregnant: "임신·출산",
  singleParent: "한부모",
  multiChild: "다자녀",
  disabled: "장애",
  newlywed: "신혼부부",
  student: "재학생",
  worker: "재직 중",
  jobSeeker: "구직 중",
  startup: "창업 준비·초기",
  senior: "만 65세 이상",
  veteran: "국가보훈대상자",
  multicultural: "다문화·북한이탈주민",
  basicRecipient: "기초생활수급자",
  nearPoor: "차상위계층",
  foreigner: "외국인·귀화자",
  business: "기업·사업자",
};

/**
 * 건강 관련 조건 — 개인정보 보호법 제23조의 민감정보.
 * 일반 동의와 따로 동의를 받아야 저장·이용할 수 있다. 동의가 없으면 이 조건은 빼고 저장·매칭한다.
 * (서버 app/api/profile 과 화면 components/ProfileForm 이 같은 목록을 쓴다)
 */
export const SENSITIVE_CONDITIONS: readonly ConditionKey[] = ["disabled", "pregnant"];

export function hasSensitive(conditions: readonly string[]): boolean {
  return conditions.some((c) => (SENSITIVE_CONDITIONS as readonly string[]).includes(c));
}

export function withoutSensitive<T extends string>(conditions: readonly T[]): T[] {
  return conditions.filter((c) => !(SENSITIVE_CONDITIONS as readonly string[]).includes(c));
}

/** 프로필 입력 화면의 묶음 — 답하기 쉬운 순서로 */
export const CONDITION_GROUPS: { title: string; keys: ConditionKey[] }[] = [
  { title: "가구", keys: ["noHome", "newlywed", "singleParent", "multiChild"] },
  { title: "상황", keys: ["pregnant", "student", "worker", "jobSeeker", "startup"] },
  { title: "해당 시", keys: ["disabled", "senior", "veteran", "multicultural", "basicRecipient", "nearPoor"] },
  { title: "대상 유형", keys: ["foreigner", "business"] },
];

// ── 자격 요건 ─────────────────────────────────────────────

export type Confidence = "high" | "medium" | "low";

export interface Eligibility {
  /** 기준 중위소득 대비 상한 % — null이면 소득 무관 */
  incomeMaxRatio: number | null;
  /** 하한 % (예: 차상위 이상 대상 사업) */
  incomeMinRatio: number | null;
  /** 만 나이 하한·상한 */
  ageMin: number | null;
  ageMax: number | null;
  /** 가구원 수 하한·상한 */
  householdMin: number | null;
  householdMax: number | null;
  /** 거주 시도 약칭 배열 — null이면 전국 */
  regions: string[] | null;
  /** 모두 충족해야 하는 조건 */
  requires: ConditionKey[];
  /** 하나라도 해당하면 대상에서 제외 */
  excludes: ConditionKey[];
  /**
   * 원문에 있으나 **자동으로 판정할 수 없는** 요건 — 공고문 문구를 그대로 적는다.
   * ("탈모증 진단", "IQ 71~84", "가족돌봄 대상", "순자산 3억 원 이하" …)
   *
   * 이 칸이 비어 있지 않으면 verdict 상한을 'maybe' 로 막는다. 요건의 절반만 구조화하고
   * 나머지를 버리면 "조건 충족" 이라고 말하게 되는데, 그게 이 서비스에서 가장 나쁜 실수다.
   */
  needsCheck: string[];
  /** 추출 신뢰도 */
  confidence: Confidence;
  /** 판단 근거가 된 원문 조각 — 사용자에게 그대로 보여준다 */
  basis?: string;
}

export const EMPTY_ELIGIBILITY: Eligibility = {
  incomeMaxRatio: null,
  incomeMinRatio: null,
  ageMin: null,
  ageMax: null,
  householdMin: null,
  householdMax: null,
  regions: null,
  requires: [],
  excludes: [],
  needsCheck: [],
  confidence: "low",
};

// ── 사용자 프로필 ─────────────────────────────────────────

export interface Profile {
  householdSize: number;
  /** 생년월일 'YYYY-MM-DD'. 만 나이·연 나이를 여기서 구한다 (lib/age.ts) */
  birthDate: string | null;
  /** 월 소득 (원). null이면 소득 조건을 평가하지 않는다 */
  monthlyIncome: number | null;
  /** 거주 시도 약칭 */
  region: string | null;
  /** 거주 시군구 — 시·군·구 사업의 거주 요건을 비교한다. null이면 그런 사업은 '확인 필요' */
  district: string | null;
  conditions: ConditionKey[];
}

export const EMPTY_PROFILE: Profile = {
  householdSize: 1,
  birthDate: null,
  monthlyIncome: null,
  region: null,
  district: null,
  conditions: [],
};

export function isProfileUsable(p: Profile): boolean {
  return p.monthlyIncome !== null || p.birthDate !== null || p.conditions.length > 0;
}

// ── 판정 ──────────────────────────────────────────────────

export type Verdict = "likely" | "maybe" | "unlikely";

/**
 * '확인 필요'의 갈래 — 사용자가 다음에 무엇을 하면 되는지가 갈래마다 다르다.
 *   no_data     : 공고문 자격 요건을 아직 읽어내지 못했다 (우리가 채워야 함)
 *   need_input  : 내가 넣지 않은 항목(소득·나이·시군구)이 있어 판정을 마치지 못했다
 *   needs_check : 공고문에만 적힌 요건이라 사람이 직접 확인해야 한다
 */
export type CheckKind = "no_data" | "need_input" | "needs_check";

export const CHECK_KIND_LABELS: Record<CheckKind, string> = {
  need_input: "내 정보를 넣으면 판정할 수 있어요",
  needs_check: "공고문 요건을 직접 확인하세요",
  no_data: "공고문 자격 요건을 읽지 못했어요",
};

export interface MatchResult {
  verdict: Verdict;
  /** 충족한 조건 설명 */
  passed: string[];
  /** 못 미친 조건 설명 */
  failed: string[];
  /** 프로필에 값이 없어 판단하지 못한 조건 */
  unknown: string[];
  /** 공고문에만 적혀 자동으로 판정할 수 없는 요건 (원문 문구 그대로) */
  needsCheck: string[];
  /** verdict 가 maybe 일 때 그 이유의 갈래 */
  checkKind: CheckKind | null;
  /** 정렬용 점수 — 높을수록 우선 노출 */
  score: number;
  /** 사업 지역과 내 지역의 관계 (사업 위치를 넘겼을 때만) */
  regionFit: RegionFit;
  /** 사업 시군구와 내 시군구의 관계 (사업 위치를 넘겼을 때만) */
  districtFit: DistrictFit;
}

/**
 * 사업이 열리는 곳(programs.region)과 내 지역의 관계
 *  national: 전국 사업 / same: 내 시도 사업 / other: 다른 시도 사업 / unknown: 판단 불가(내 지역 미입력·이상한 지역 값)
 */
export type RegionFit = "national" | "same" | "other" | "unknown";

export function regionFit(profileRegion: string | null, programRegion: string | null | undefined): RegionFit {
  const raw = (programRegion ?? "").trim();
  if (!raw || raw === "전국") return "national";
  const sido = normalizeSido(raw);
  if (!sido || !profileRegion) return "unknown";
  return sido === profileRegion ? "same" : "other";
}

/**
 * 사업 시군구(programs.district)와 내 시군구의 관계
 *  none: 시도 전체 대상(시군구 없음) / same: 내 시군구 / other: 다른 시군구 / unknown: 내 시군구 미입력
 */
export type DistrictFit = "none" | "same" | "other" | "unknown";

export function districtFit(
  profileDistrict: string | null,
  programDistrict: string | null | undefined,
): DistrictFit {
  if (isSidoWide(programDistrict)) return "none";
  if (!profileDistrict) return "unknown";
  return districtMatches(programDistrict, profileDistrict) ? "same" : "other";
}

/**
 * 프로필과 자격 요건을 대조한다.
 *
 * - failed가 하나라도 있으면 unlikely
 * - 판단 근거(passed)가 없거나, 나이·소득 조건을 판단하지 못했으면 maybe
 * - 그 외에는 likely
 *
 * 요건이 비어 있는(추출 실패) 사업은 배제하지 않고 maybe로 남긴다.
 * 정보가 없다는 이유로 기회를 가리면 서비스의 목적에 어긋난다.
 */
export function matchEligibility(
  profile: Profile,
  e: Eligibility,
  /** 사업이 열리는 곳 — 주면 다른 시도·다른 시군구 사업을 '미해당'으로 거른다 */
  place?: { region: string | null; district?: string | null },
): MatchResult {
  const passed: string[] = [];
  const failed: string[] = [];
  const unknown: string[] = [];

  // 소득
  if (e.incomeMaxRatio !== null || e.incomeMinRatio !== null) {
    if (profile.monthlyIncome === null) {
      unknown.push("소득 기준");
    } else {
      const ratio = incomeRatio(profile.monthlyIncome, profile.householdSize);
      if (e.incomeMaxRatio !== null && ratio > e.incomeMaxRatio) {
        failed.push(`소득 기준 중위 ${e.incomeMaxRatio}% 이하 (현재 ${ratio}%)`);
      } else if (e.incomeMinRatio !== null && ratio < e.incomeMinRatio) {
        failed.push(`소득 기준 중위 ${e.incomeMinRatio}% 이상 (현재 ${ratio}%)`);
      } else {
        passed.push(
          e.incomeMaxRatio !== null
            ? `소득 기준 충족 (중위 ${e.incomeMaxRatio}% 이하)`
            : `소득 기준 충족`
        );
      }
    }
  }

  // 연령 — 만 나이가 원칙이지만 공고가 출생연도 구간으로 적힌 사업이 섞여 있다.
  // 둘 다 보고 3단으로 판정한다 (lib/age.ts). 받을 수 있는 사람을 놓치지 않는 게 우선.
  if (e.ageMin !== null || e.ageMax !== null) {
    const range =
      e.ageMin !== null && e.ageMax !== null
        ? `만 ${e.ageMin}~${e.ageMax}세`
        : e.ageMin !== null
          ? `만 ${e.ageMin}세 이상`
          : `만 ${e.ageMax}세 이하`;
    switch (ageVerdict(profile.birthDate, e.ageMin, e.ageMax)) {
      case "pass":
        passed.push("연령 기준 충족");
        break;
      case "fail":
        failed.push(`연령 ${range}`);
        break;
      default:
        // 생년월일 미입력이거나, 만 나이로는 벗어나는데 연 나이로는 들어오는 경계
        unknown.push(profile.birthDate ? `연령 ${range} (생일 기준 확인 필요)` : "연령 기준");
    }
  }

  // 가구원 수
  if (e.householdMin !== null && profile.householdSize < e.householdMin) {
    failed.push(`${e.householdMin}인 이상 가구`);
  } else if (e.householdMax !== null && profile.householdSize > e.householdMax) {
    failed.push(`${e.householdMax}인 이하 가구`);
  } else if (e.householdMin !== null || e.householdMax !== null) {
    passed.push("가구원 수 조건 충족");
  }

  // 지역
  if (e.regions && e.regions.length > 0) {
    if (!profile.region) {
      unknown.push("거주 지역");
    } else if (!e.regions.includes(profile.region)) {
      failed.push(`${e.regions.join("·")} 거주자 대상`);
    } else {
      passed.push(`${profile.region} 거주 조건 충족`);
    }
  }

  // 필수 조건
  // 2026-12-29: `basicRecipient` 와 `nearPoor` 가 함께 있으면 원문의 "수급자 또는 차상위" 처럼 택1(OR) 조건이다
  // (docs/refine-rules.md — 두 키를 함께 적는 관행). AND 로 따지면 한쪽만 해당한 사용자가 조건 미해당으로 떨어지므로
  // 둘을 하나의 OR 그룹으로 판정한다 — 둘 중 하나라도 프로필에 있으면 통과, 어느 쪽도 없으면 미해당.
  const lowIncomeEither =
    e.requires.includes("basicRecipient") && e.requires.includes("nearPoor");
  for (const key of e.requires) {
    if (lowIncomeEither && (key === "basicRecipient" || key === "nearPoor")) continue;
    if (profile.conditions.includes(key)) {
      passed.push(CONDITION_LABELS[key]);
    } else {
      failed.push(`${CONDITION_LABELS[key]} 해당자 대상`);
    }
  }
  if (lowIncomeEither) {
    if (profile.conditions.includes("basicRecipient") || profile.conditions.includes("nearPoor")) {
      passed.push("기초생활수급자·차상위계층");
    } else {
      failed.push("기초생활수급자·차상위계층 해당자 대상");
    }
  }

  // 제외 조건
  for (const key of e.excludes) {
    if (profile.conditions.includes(key)) {
      failed.push(`${CONDITION_LABELS[key]}는 대상에서 제외`);
    }
  }

  // 사업 위치 — 자격 조건 칸이 비어 있어도 사업 지역은 확실한 정보다.
  // 다른 시도 사업은 미해당. 내 시도 사업은 지역만 맞을 뿐 나이·소득은 모르므로 '충족'으로 치지 않고 순서만 올린다.
  const fit: RegionFit = place ? regionFit(profile.region, place.region) : "unknown";
  // 시군구 — 지자체 사업은 관내 거주가 당락이다. 서울에 살아도 강서구 사업은 마포구 주민에게 해당되지 않는다.
  const dfit: DistrictFit = place ? districtFit(profile.district, place.district) : "unknown";
  if (fit === "other") failed.push(`${normalizeSido((place?.region ?? "").trim())} 지역 사업`);
  else if (dfit === "other") failed.push(`${(place?.district ?? "").trim()} 거주자 대상`);
  else if (dfit === "unknown" && place && !profile.district && !isSidoWide(place.district)) {
    // 내 시군구를 안 넣었으면 그 사업의 거주 요건을 확인할 수 없다 — '충족'이라고 말하지 않는다
    unknown.push("거주 시군구");
  } else if (fit === "unknown" && place && !profile.region && (place.region ?? "").trim() && !unknown.includes("거주 지역"))
    unknown.push("거주 지역"); // 지역 요건에서 이미 넣었으면 두 번 세지 않는다 (점수·화면 중복)

  // 공고문에만 적혀 자동 판정이 불가능한 요건 — 구조화한 값만 보고 '충족'이라 하지 않는다
  const needsCheck = e.needsCheck;

  let verdict: Verdict;
  if (failed.length > 0) verdict = "unlikely";
  else if (needsCheck.length > 0) verdict = "maybe";
  else if (passed.length === 0) verdict = "maybe";
  // 나이·소득·내 시군구는 당락을 가르는 조건이다 — 입력이 없어 못 본 채로 '조건 충족'이라 하지 않는다
  else if (unknown.some((u) => u.startsWith("소득") || u.startsWith("연령") || u === "거주 시군구"))
    verdict = "maybe";
  else verdict = "likely";

  // '확인 필요'가 왜 확인 필요한지 — 화면이 세 갈래로 나눠 다음 행동을 안내한다
  const hasRequirements =
    e.incomeMaxRatio !== null ||
    e.incomeMinRatio !== null ||
    e.ageMin !== null ||
    e.ageMax !== null ||
    e.householdMin !== null ||
    e.householdMax !== null ||
    (e.regions?.length ?? 0) > 0 ||
    e.requires.length > 0 ||
    e.excludes.length > 0 ||
    needsCheck.length > 0;
  const checkKind: CheckKind | null =
    verdict !== "maybe"
      ? null
      : !hasRequirements
        ? "no_data"
        : needsCheck.length > 0
          ? "needs_check"
          : unknown.length > 0
            ? "need_input"
            : "needs_check";

  // 근거가 많을수록, 신뢰도가 높을수록 위로
  const confidenceBonus = e.confidence === "high" ? 2 : e.confidence === "medium" ? 1 : 0;
  const score =
    verdict === "likely"
      ? 100 + passed.length * 5 + confidenceBonus - unknown.length * 2
      : verdict === "maybe"
        ? 50 + passed.length - unknown.length + (fit === "same" ? 10 : fit === "national" ? 5 : 0)
        : 0;

  return { verdict, passed, failed, unknown, needsCheck, checkKind, score, regionFit: fit, districtFit: dfit };
}

export const VERDICT_LABELS: Record<Verdict, string> = {
  likely: "조건 충족",
  maybe: "확인 필요",
  unlikely: "조건 미해당",
};
