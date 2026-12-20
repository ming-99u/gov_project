/**
 * 생활 계산기 법정 수치와 계산식 — 한 곳에서 관리한다.
 *
 * 화면(app/calculator/*)·해설 사례(lib/calc-guides.ts)·테스트가 모두 이 함수를 쓴다.
 * 새 연도로 바꿀 때: 아래 수치를 고시대로 고치고, PREV 에 직전 연도 값을 옮기고, RULES_YEAR 를 올린다
 * (lib/seo.ts 의 CALC_BASE_YEAR 가 이 값을 따른다). 공식 발표가 아직 없는 값은 바꾸지 않고
 * lib/calc-year-status.ts 의 '아직 발표 전' 목록에 적는다 — 화면에 그대로 안내된다.
 * (확인일은 DB `curated_pages`(kind='calc_rule')의 `verified_at` 이 화면에 나간다 — 코드 상수는 fallback.
 *  DB payload 의 year 가 이 파일의 year 보다 작으면 지난 해 값으로 보고 무시한다 — isStaleCalcPayload)
 *
 * 2027년 전환 (2026-12-20 확인)
 *  - 최저임금 10,700원: 최저임금위원회 2026.7.14 의결, 고용노동부 2026.8.5 고시 (2027.1.1~12.31)
 *  - 구직급여 하한 = 최저임금 × 80% × 소정근로시간 → 8시간 68,480원. 2027년 상한액(시행령 제68조)은
 *    아직 바뀌지 않아 68,100원 그대로 — 하한액이 상한액보다 크면 하한액을 준다(고용보험법 제46조②).
 *    '주 6일 지급'·고용보험료율 2.0% 개편은 2026.9.1 정부안(고용보험위원회)일 뿐 확정 전이라 넣지 않았다.
 *  - 건강보험료율 7.19% 동결: 건강보험정책심의위원회 2026.9.8 (보건복지부)
 *  - 장기요양보험료율 소득 대비 0.9994%(건강보험료의 13.90%): 장기요양위원회 2026.10.30 (보건복지부)
 *  - 국민연금 10%: 국민연금법 개정(2025.3 국회 통과) — 2026년 9.5%에서 매년 0.5%p 인상.
 *    기준소득월액 41만~659만 원은 보건복지부 고시 제2026-31호(2026.7~2027.6) 그대로.
 *  - 고용보험 근로자 부담 0.9%: 2.0%(근로자 1.0%) 인상안은 확정 전이라 0.9% 유지.
 *  - 기준 중위소득: 중앙생활보장위원회 2026.7.28 의결 (보건복지부 2027년 기준 중위소득) — lib/median-income.ts
 *  - 육아휴직 급여·퇴직소득세: 2027년에 바뀐 고시·법 개정이 없어 2026년 기준 그대로.
 *  - 근로장려금: 2027년 신청(2026년 귀속)분은 기준이 같다. 2026 세제개편안(최대 360만 원 등)은
 *    2027년 귀속분부터이고 국회 확정 전이다.
 *  - 기초연금: 2027년 기준연금액·선정기준액 고시 전 — 2026년 고시(제2026-156호) 값 그대로.
 *  - 전세대출: 2026년 10월 고시 변동금리 그대로 (2027년 금리 고시 전).
 *
 * 2026년 출처 (2026-11-05 확인)
 *  - 최저임금 10,320원: 고용노동부 고시 제2025-47호 (2026.1.1~12.31)
 *  - 구직급여 상한 68,100원·하한 최저임금×80%×소정근로시간: 고용보험법 시행령 (2026.1.1 이후 이직자)
 *  - 건강보험료율 7.19%, 장기요양 0.9448%(건강보험료의 13.14%): 국민건강보험공단 2026년 안내
 *  - 국민연금 9.5%(2026~ 매년 0.5%p 인상), 기준소득월액 41만~659만 원: 보건복지부 고시 제2026-31호 (2026.7~2027.6)
 *  - 육아휴직 급여: 고용보험법 시행령 (2025.1.1 시행, 2026년 동일)
 *  - 퇴직소득세: 소득세법 제48조·제55조 (근속연수공제 2023.1.1 이후 퇴직분)
 *
 * 추가 (2026-11-18 확인)
 *  - 근로장려금: 조세특례제한법 제100조의3·제100조의5·제100조의7, 시행령 별표(산정표), 국세청 2026.4.30 보도자료 (2025년 귀속분)
 *  - 기초연금: 기초연금법 제5조~제8조, 시행령 제10조·제11조, 보건복지부고시 제2026-156호 (2026년 선정기준액 247만·395.2만 원, 기준연금액 349,700원)
 *  - 전세대출: 주택도시기금 버팀목·청년·신혼부부·신생아 특례 상품안내 (2026.10 고시 변동금리), 국토교통부 2025.2.23 보도자료
 */

export const RULES_YEAR = 2027;
/**
 * 코드에 박아 둔 기본 확인일 — **DB(`curated_pages` kind='calc_rule' 의 `verified_at`)가 있으면 그 날짜가 화면에 나간다.**
 * (2026-12-06 이전에는 이 값이 화면·`llms.txt`·사이트맵에 그대로 나가서, 오늘 재확인해도 2026-11-05 로 굳어 보였다)
 * DB 확인일은 `loadCalcVerifiedDates()`(lib/calc-config.ts) 가 읽고, 화면은 `pickVerifiedAt()` 으로 고른다.
 * 이 값은 **DB 가 비었거나 빌드처럼 DB 에 못 붙는 때의 fallback** 이다.
 */
export const RULES_CHECKED_AT = "2026-12-20";
/** 2026-11-18 추가한 계산기(근로장려금·기초연금·전세대출)의 법정 기준 확인일 */
export const GROWTH_CHECKED_AT = "2026-11-18";

import { BASE_MONTHLY_INCOME, BENEFIT_THRESHOLDS, HOUSEHOLD_INCREMENT, MEDIAN_INCOME_YEAR } from "./median-income";

// ── 실업급여(구직급여) ─────────────────────────────────────
export const UNEMPLOYMENT = {
  /** 2027년 최저임금 (고용노동부 고시, 2027.1.1~) */
  minWageHourly: 10_700,
  /** 구직급여 하루 상한 — 2027년 시행령 개정 전이라 2026년 값. 하한액(8시간 68,480원)이 더 커서 전일제는 하한액을 받는다 */
  dailyUpper: 68_100,
  /** 구직급여 = 평균임금(일) × 60% */
  rate: 0.6,
  /** 하한 = 최저임금 × 80% × 1일 소정근로시간 */
  lowerRate: 0.8,
};
export const UNEMPLOYMENT_PREV = { year: 2026, minWageHourly: 10_320, dailyUpper: 68_100 };

/**
 * [피보험기간 상한(년, 미만), 50세 미만, 50세 이상·장애인].
 * 상한이 없는 마지막 칸은 null — JSON(DB calc_rule)으로 내보낼 수 있게 Infinity 대신 null 을 쓴다.
 */
export type BenefitDayRow = [number | null, number, number];
export const BENEFIT_DAYS: BenefitDayRow[] = [
  [1, 120, 120],
  [3, 150, 180],
  [5, 180, 210],
  [10, 210, 240],
  [null, 240, 270],
];

/** 하한 = 최저임금 × 80% × 소정근로시간. 시간은 4~8 (4시간 이하는 4시간으로, 8시간 초과도 8시간으로) */
export function unemploymentLower(dailyHours = 8, minWage = UNEMPLOYMENT.minWageHourly, lowerRate = UNEMPLOYMENT.lowerRate): number {
  const h = Math.min(8, Math.max(4, dailyHours));
  return Math.round(minWage * lowerRate * h);
}

export function benefitDays(insuredYears: number, over50: boolean, rows: BenefitDayRow[] = BENEFIT_DAYS): number {
  for (const [limit, under, over] of rows) {
    if (limit === null || insuredYears < limit) return over50 ? over : under;
  }
  const last = rows[rows.length - 1];
  return over50 ? (last?.[2] ?? 270) : (last?.[1] ?? 240);
}

export interface UnemploymentInput {
  /** 퇴직 전 3개월 평균 월급(세전) */
  monthlyWage: number;
  insuredYears: number;
  over50: boolean;
  /** 1일 소정근로시간 (전일제 8) */
  dailyHours?: number;
}

export function calcUnemployment(
  { monthlyWage, insuredYears, over50, dailyHours = 8 }: UnemploymentInput,
  rules: UnemploymentRules = DEFAULT_CALC_RULES.unemployment
) {
  // 평균임금(일) = 퇴직 전 3개월 임금 총액 ÷ 그 기간 일수(약 91일)
  const avgDailyWage = (monthlyWage * 3) / 91;
  const rawDaily = avgDailyWage * rules.rate;
  const lower = unemploymentLower(dailyHours, rules.minWageHourly, rules.lowerRate);
  // 상한은 기초일액에 걸리고(제45조⑤), 그렇게 나온 일액이 최저구직급여일액보다 낮으면 하한액을 준다(제46조②).
  // 그래서 하한액이 상한액보다 커지는 해(2027년: 하한 68,480원 > 상한 68,100원)에는 하한액이 이긴다.
  const capped = Math.min(rules.dailyUpper, rawDaily);
  const isLower = lower > capped || rawDaily <= lower;
  const dailyBenefit = Math.round(Math.max(lower, capped));
  const days = benefitDays(insuredYears, over50, rules.benefitDays);
  return {
    avgDailyWage,
    rawDaily,
    lower,
    dailyBenefit,
    days,
    total: dailyBenefit * days,
    monthly: dailyBenefit * 30,
    isUpper: !isLower && rawDaily >= rules.dailyUpper,
    isLower,
    /** 하한액(이 근로시간 기준)이 상한액 이상이라 누구나 하한액을 받는 해 */
    lowerOverUpper: lower >= rules.dailyUpper,
  };
}

// ── 육아휴직 급여 ──────────────────────────────────────────
export interface LeaveSegment {
  period: string;
  rate: number;
  upper: number;
  lower: number;
}

export const LEAVE_LOWER = 700_000;

/** 일반 육아휴직: 1~3개월 / 4~6개월 / 7개월~ */
export const LEAVE_STANDARD: LeaveSegment[] = [
  { period: "1~3개월", rate: 1.0, upper: 2_500_000, lower: LEAVE_LOWER },
  { period: "4~6개월", rate: 1.0, upper: 2_000_000, lower: LEAVE_LOWER },
  { period: "7개월~", rate: 0.8, upper: 1_600_000, lower: LEAVE_LOWER },
];

/** 6+6 부모육아휴직제: 생후 18개월 이내 자녀, 부모 모두 휴직 시 각자의 첫 6개월 */
export const LEAVE_BOTH: LeaveSegment[] = [2_000_000, 2_500_000, 3_000_000, 3_500_000, 4_000_000, 4_500_000].map(
  (upper, i) => ({ period: `${i + 1}개월`, rate: 1.0, upper, lower: LEAVE_LOWER })
);

/** 일반 육아휴직 최대 기간(개월). 부모 모두 3개월 이상 쓰면 각자 18개월까지 늘어난다 */
export const LEAVE_MAX_MONTHS = 12;
export const LEAVE_MAX_MONTHS_EXTENDED = 18;

function leaveSegmentFor(month: number, both: boolean, rules: ParentalLeaveRules = DEFAULT_CALC_RULES["parental-leave"]): LeaveSegment {
  if (both && month <= 6) return rules.both[month - 1] ?? rules.standard[0];
  if (month <= 3) return rules.standard[0];
  if (month <= 6) return rules.standard[1] ?? rules.standard[0];
  return rules.standard[2] ?? rules.standard[1] ?? rules.standard[0];
}

/** 월별 육아휴직 급여 — 통상임금 × 지급률을 상·하한 사이로 */
export function calcParentalLeave(
  monthlyOrdinaryWage: number,
  months: number,
  both = false,
  rules: ParentalLeaveRules = DEFAULT_CALC_RULES["parental-leave"]
) {
  const m = Math.max(0, Math.min(Math.floor(months), rules.maxMonthsExtended));
  const rows = Array.from({ length: m }, (_, i) => {
    const seg = leaveSegmentFor(i + 1, both, rules);
    const raw = monthlyOrdinaryWage * seg.rate;
    const benefit = Math.round(Math.min(seg.upper, Math.max(seg.lower, raw)));
    return { month: i + 1, ...seg, raw, benefit };
  });
  const total = rows.reduce((s, r) => s + r.benefit, 0);
  return { rows, total, average: m ? total / m : 0 };
}

// ── 4대 보험 근로자 부담분 ─────────────────────────────────
export const INSURANCE = {
  /** 건강보험료율 (노사 합산) */
  health: 0.0719,
  /** 장기요양보험료 = 건강보험료 × 13.90% (소득 대비 0.9994%, 2027년) */
  longTermOfHealth: 0.139,
  /** 고용보험 실업급여분 근로자 부담 */
  employWorker: 0.009,
  /** 국민연금 (노사 합산) — 2027년 10% (2026년 9.5%에서 매년 0.5%p) */
  pension: 0.1,
  /** 국민연금 기준소득월액 (2026.7~2027.6) */
  pensionFloor: 410_000,
  pensionCap: 6_590_000,
};
export const INSURANCE_PREV = {
  year: 2026,
  health: 0.0719,
  longTermOfHealth: 0.1314,
  pension: 0.095,
  pensionCap: 6_590_000,
};

/** 원 단위 아래는 버린다 (보험료 고지 방식과 같게 10원 미만 절사) */
const floor10 = (n: number) => Math.floor(Math.round(n) / 10) * 10; // 부동소수 오차(26999.99…) 방지로 원 단위 반올림 후 절사

export function calcInsurance(monthlyPay: number, rules: InsuranceRules = DEFAULT_CALC_RULES["health-insurance"]) {
  const healthTotal = floor10(monthlyPay * rules.health);
  const healthWorker = floor10(healthTotal / 2);
  const ltTotal = floor10(healthTotal * rules.longTermOfHealth);
  const ltWorker = floor10(ltTotal / 2);
  const employWorker = floor10(monthlyPay * rules.employWorker);
  const pensionBase = Math.min(rules.pensionCap, Math.max(rules.pensionFloor, monthlyPay));
  const pensionWorker = floor10((pensionBase * rules.pension) / 2);
  const totalWorker = healthWorker + ltWorker + employWorker + pensionWorker;
  return { healthWorker, ltWorker, employWorker, pensionWorker, pensionBase, totalWorker };
}

// ── 퇴직금·퇴직소득세 ──────────────────────────────────────
/** 퇴직금 = 평균임금(일) × 30일 × 재직일수/365 */
export function calcSeverancePay(monthlyWage: number, annualBonus: number, totalDays: number) {
  const threeMonth = monthlyWage * 3 + (annualBonus * 3) / 12;
  const avgDaily = threeMonth / 91;
  return { avgDaily, severance: avgDaily * 30 * (totalDays / 365) };
}

/** 근속연수공제 (2023.1.1 이후 퇴직) — 근속연수는 1년 미만 올림 */
export function serviceYearsDeduction(years: number): number {
  const y = Math.ceil(years);
  if (y <= 5) return 1_000_000 * y;
  if (y <= 10) return 5_000_000 + 2_000_000 * (y - 5);
  if (y <= 20) return 15_000_000 + 2_500_000 * (y - 10);
  return 40_000_000 + 3_000_000 * (y - 20);
}

/** 환산급여공제 */
export function convertedPayDeduction(converted: number): number {
  if (converted <= 8_000_000) return converted;
  if (converted <= 70_000_000) return 8_000_000 + (converted - 8_000_000) * 0.6;
  if (converted <= 100_000_000) return 45_200_000 + (converted - 70_000_000) * 0.55;
  if (converted <= 300_000_000) return 61_700_000 + (converted - 100_000_000) * 0.45;
  return 151_700_000 + (converted - 300_000_000) * 0.35;
}

/** 종합소득세 기본세율 (2023~) */
export function basicIncomeTax(base: number): number {
  const brackets: [number, number, number][] = [
    // [상한, 세율, 누진공제]
    [14_000_000, 0.06, 0],
    [50_000_000, 0.15, 1_260_000],
    [88_000_000, 0.24, 5_760_000],
    [150_000_000, 0.35, 15_440_000],
    [300_000_000, 0.38, 19_940_000],
    [500_000_000, 0.4, 25_940_000],
    [1_000_000_000, 0.42, 35_940_000],
    [Infinity, 0.45, 65_940_000],
  ];
  const [, rate, ded] = brackets.find(([cap]) => base <= cap)!;
  return Math.max(0, base * rate - ded);
}

/** 퇴직소득세(지방소득세 10% 포함) — 근속연수공제 → 환산급여 → 환산급여공제 → 기본세율 → 연분연승 */
export function calcSeveranceTax(severance: number, workYears: number) {
  if (workYears <= 0 || severance <= 0) return { tax: 0, incomeTax: 0, localTax: 0 };
  const years = Math.ceil(workYears);
  const afterYears = Math.max(0, severance - serviceYearsDeduction(years));
  const converted = (afterYears * 12) / years;
  const taxBase = Math.max(0, converted - convertedPayDeduction(converted));
  const incomeTax = Math.floor((basicIncomeTax(taxBase) / 12) * years);
  const localTax = Math.floor(incomeTax * 0.1);
  return { tax: incomeTax + localTax, incomeTax, localTax };
}

// ── 근로장려금 (2025년 귀속 = 2026년 신청분) ─────────────────
/**
 * 출처: 조세특례제한법 제100조의3(신청자격)·제100조의5(산정)·제100조의7(결정),
 *       같은 법 시행령 별표(근로장려금산정표), 국세청 2026년 4월 30일 보도자료.
 * 산정식은 점증(소득 × 최대액 / 점증 끝) → 평탄(최대액) → 점감(최대액 − (소득 − 평탄 끝) × 최대액 / 점감 길이).
 * 실제 결정액은 시행령 산정표(10만 원 단위)를 쓰므로 구간 안에서 식보다 조금 높을 수 있다.
 */
export type EarnedIncomeHousehold = "single" | "singleEarner" | "dual";

export const EARNED_INCOME = {
  /** 총소득(부부합산) 기준금액 — 이 금액 미만이어야 신청 가능 */
  incomeCap: { single: 22_000_000, singleEarner: 32_000_000, dual: 44_000_000 } as Record<EarnedIncomeHousehold, number>,
  /** 최대 지급액 */
  maxAmount: { single: 1_650_000, singleEarner: 2_850_000, dual: 3_300_000 } as Record<EarnedIncomeHousehold, number>,
  /** 점증 구간 끝 */
  riseEnd: { single: 4_000_000, singleEarner: 7_000_000, dual: 8_000_000 } as Record<EarnedIncomeHousehold, number>,
  /** 평탄 구간 끝 (= 점감 시작) */
  flatEnd: { single: 9_000_000, singleEarner: 14_000_000, dual: 17_000_000 } as Record<EarnedIncomeHousehold, number>,
  /** 가구원 재산 합계 상한 — 이 금액 이상이면 대상 아님 (부채 차감 없음) */
  assetCap: 240_000_000,
  /** 재산 합계가 이 금액 이상이면 산정액의 50%만 지급 */
  assetCutStart: 170_000_000,
  assetCutRate: 0.5,
  /** 기한 후 신청(6월 2일~12월 1일) 감액 */
  lateRate: 0.95,
  /** 결정액 최소 규칙 (제100조의7③) */
  minAmount: 15_000,
  riseFloor: 100_000,
  fallFloor: 30_000,
};

/** 2024년 귀속 → 2025년 귀속에서 달라진 것 */
export const EARNED_INCOME_PREV = {
  year: 2024,
  /** 맞벌이 총소득 기준금액이 3,800만 원에서 4,400만 원으로 올랐다 */
  dualIncomeCap: 38_000_000,
};

export type EarnedIncomeStep = "rise" | "flat" | "fall" | "none";

export interface EarnedIncomeInput {
  household: EarnedIncomeHousehold;
  /** 부부합산 총급여액 등 (연, 원) */
  grossPay: number;
  /** 가구원 전체 재산 합계 (원) */
  assets?: number;
  /** 기한 후 신청 여부 (결정액의 95%) */
  late?: boolean;
}

export function calcEarnedIncome(
  { household, grossPay, assets = 0, late = false }: EarnedIncomeInput,
  rules: EarnedIncomeRules = DEFAULT_CALC_RULES["earned-income"]
) {
  const cap = rules.incomeCap[household];
  const max = rules.maxAmount[household];
  const riseEnd = rules.riseEnd[household];
  const flatEnd = rules.flatEnd[household];

  let step: EarnedIncomeStep = "none";
  let raw = 0;
  if (grossPay > 0 && grossPay < riseEnd) {
    step = "rise";
    raw = (grossPay * max) / riseEnd;
  } else if (grossPay >= riseEnd && grossPay < flatEnd) {
    step = "flat";
    raw = max;
  } else if (grossPay >= flatEnd && grossPay < cap) {
    step = "fall";
    raw = max - ((grossPay - flatEnd) * max) / (cap - flatEnd);
  }

  const incomeQualified = grossPay > 0 && grossPay < cap;
  const assetQualified = assets < rules.assetCap;
  const assetCut = assets >= rules.assetCutStart ? rules.assetCutRate : 1;
  const lateCut = late ? rules.lateRate : 1;

  // 10원 미만 버림 (돈표·실무 처리와 같게)
  const floor10 = (n: number) => Math.floor(Math.round(n) / 10) * 10;
  let amount = floor10(raw * assetCut * lateCut);
  if (amount < rules.minAmount) {
    amount = 0;
  } else if (step === "rise" && amount < rules.riseFloor) {
    amount = rules.riseFloor;
  } else if (step === "fall" && amount < rules.fallFloor) {
    amount = rules.fallFloor;
  }

  return {
    eligible: incomeQualified && assetQualified && amount > 0,
    /** 대상이 아닐 때 이유 */
    reason: !incomeQualified ? ("income" as const) : !assetQualified ? ("asset" as const) : amount === 0 ? ("amount" as const) : null,
    step,
    raw,
    amount,
    assetCut,
    lateCut,
    max,
    cap,
    /** 최대 지급액 대비 */
    ratio: max > 0 ? amount / max : 0,
  };
}

// ── 기초연금 (2026년) ─────────────────────────────────────────
/**
 * 출처: 기초연금법 제5조·제6조·제7조·제8조, 같은 법 시행령 제10조·제11조,
 *       보건복지부고시 제2026-156호(2026년 선정기준액·기준연금액),
 *       보건복지부 2026년 1월 1일 보도자료, 정부24 기초연금 안내.
 *
 * 2026년: 선정기준액 단독 247만 원 / 부부 395만 2천 원, 기준연금액 349,700원.
 * 부부가 둘 다 받으면 각자 20% 감액 → 1인 279,760원, 부부 합계 559,520원.
 * 소득인정액 = 소득평가액 + 재산의 소득환산액.
 *  - 소득평가액 = 0.7 × (근로소득 − 116만 원) + 기타소득(국민연금·사업·이자 등)
 *  - 재산의 소득환산액 = {(일반재산 − 기본재산액) + (금융재산 − 2,000만 원) − 부채} × 4% ÷ 12
 * 소득역전방지 감액: 소득인정액 + 기초연금액이 선정기준액을 넘으면 (선정기준액 − 소득인정액)까지만,
 *                      하한은 기준연금액의 10%(단독)·20%(부부 합산).
 */
export type PensionArea = "metro" | "city" | "rural";
export type PensionHousehold = "single" | "couple";

export const BASIC_PENSION = {
  /** 2026년 기준연금액(단독 최대) */
  baseAmount: 349_700,
  /** 부부가구 1인 감액 후 금액 = 기준연금액 × 80% */
  coupleRate: 0.8,
  /** 2026년 선정기준액 */
  selectSingle: 2_470_000,
  selectCouple: 3_952_000,
  /** 근로소득 기본공제(월) + 추가공제 30% → 소득평가액은 70% */
  workDeduction: 1_160_000,
  workRate: 0.7,
  /** 금융재산 기본공제 */
  financialDeduction: 20_000_000,
  /** 재산의 소득환산율(연 4%) */
  conversionRate: 0.04,
  /** 지역별 기본재산액 */
  baseProperty: { metro: 135_000_000, city: 85_000_000, rural: 72_500_000 } as Record<PensionArea, number>,
  /** 소득역전방지 감액 하한 — 기준연금액의 10%(단독) / 20%(부부 합산) */
  antiInversionSingle: 0.1,
  antiInversionCouple: 0.2,
  /** 국민연금 연계감액: 국민연금 급여액이 기준연금액의 150%를 넘으면 감액될 수 있다 */
  pensionLinkStart: 1.5,
};

export interface BasicPensionInput {
  household: PensionHousehold;
  /** 월 근로소득 (세전) */
  workIncome?: number;
  /** 월 기타소득 — 국민연금·사업·이자·임대 등 */
  otherIncome?: number;
  /** 일반재산 (주택·전세보증금·토지 등) */
  generalAssets?: number;
  /** 금융재산 (예금·주식 등) */
  financialAssets?: number;
  /** 부채 */
  debt?: number;
  area?: PensionArea;
  /** 국민연금 월 수령액 — 연계감액 가능성 안내에만 쓴다 */
  nationalPension?: number;
}

export function calcBasicPension(
  {
    household,
    workIncome = 0,
    otherIncome = 0,
    generalAssets = 0,
    financialAssets = 0,
    debt = 0,
    area = "metro",
    nationalPension = 0,
  }: BasicPensionInput,
  rules: BasicPensionRules = DEFAULT_CALC_RULES["basic-pension"]
) {
  const select = household === "couple" ? rules.selectCouple : rules.selectSingle;
  const base = household === "couple" ? rules.baseAmount * rules.coupleRate : rules.baseAmount;
  const full = household === "couple" ? base * 2 : base; // 부부 합계 상한

  const workAssessed = Math.round(Math.max(0, workIncome - rules.workDeduction) * rules.workRate);
  const generalRemain = Math.max(0, generalAssets - rules.baseProperty[area]);
  const financialRemain = Math.max(0, financialAssets - rules.financialDeduction);
  const propertyRemain = Math.max(0, generalRemain + financialRemain - Math.max(0, debt));
  const propertyConverted = Math.round((propertyRemain * rules.conversionRate) / 12);

  const assessed = Math.round(workAssessed + otherIncome + propertyConverted);
  const qualified = assessed <= select;

  // 소득역전방지 감액 — 소득인정액 + 급여가 선정기준액을 넘지 않게
  const room = Math.max(0, select - assessed);
  const floor = full * (household === "couple" ? rules.antiInversionCouple : rules.antiInversionSingle);
  const monthlyTotal = qualified ? Math.round(Math.min(full, Math.max(floor, room))) : 0;
  const monthlyEach = household === "couple" ? Math.round(monthlyTotal / 2) : monthlyTotal;

  return {
    eligible: qualified,
    select,             // 선정기준액
    base,               // 1인 기준금액 (부부는 20% 감액 후)
    full,               // 가구 합계 상한
    assessed,           // 소득인정액
    ratio: select > 0 ? assessed / select : 0,
    workAssessed,
    propertyConverted,
    propertyRemain,
    monthlyEach,        // 1인 월 수령액
    monthlyTotal,       // 가구 월 합계
    yearly: monthlyTotal * 12,
    /** 소득역전방지 감액이 적용됐는지 */
    antiInversion: qualified && room < full,
    /** 국민연금 연계감액 가능성 (급여액이 기준연금액의 150% 초과) */
    pensionLinkRisk: nationalPension > rules.baseAmount * rules.pensionLinkStart,
    pensionLinkThreshold: Math.round(rules.baseAmount * rules.pensionLinkStart),
  };
}

// ── 전세자금대출 (버팀목·신생아 특례, 2026년) ────────────────
/**
 * 출처: 주택도시기금 버팀목전세자금·청년전용 버팀목·신혼부부전용 전세자금·신생아 특례 버팀목 상품안내
 *       (2026년 10월 고시 변동금리), 국토교통부 2025.2.23 보도자료(지방 0.2%p 인하).
 * 한도 = min(호당 한도, 임차보증금 × 보증금 대비 비율). 지방 소재 주택은 금리 0.2%p 인하.
 * 월 이자는 만기일시상환(이자만 납부) 기준이다.
 */
export type JeonseRegion = "capital" | "local";

export const JEONSE = {
  /** 지방 주택 금리 인하폭 */
  localDiscount: 0.002,
  /** 자산(순자산) 기준 — 버팀목·신생아 특례 공통 */
  netAssetCap: 345_000_000,
  /** 청년전용 나이 */
  youthAgeMin: 19,
  youthAgeMax: 34,
  /** 상품별 조건 */
  products: {
    general:   { name: "버팀목 전세자금(일반)", incomeCap: 50_000_000, incomeCapTwoKids: 60_000_000, incomeCapNewlywed: 75_000_000,
                 limit: { capital: 120_000_000, local: 80_000_000 }, limitNewlywed: { capital: 250_000_000, local: 160_000_000 },
                 depositCap: { capital: 300_000_000, local: 200_000_000 }, depositCapNewlywed: { capital: 400_000_000, local: 300_000_000 },
                 ltv: 0.7, ltvNewlywed: 0.8 },
    youth:     { name: "청년전용 버팀목", incomeCap: 50_000_000, incomeCapTwoKids: 60_000_000, incomeCapNewlywed: 75_000_000,
                 limit: { capital: 150_000_000, local: 150_000_000 }, limitNewlywed: null,
                 depositCap: { capital: 300_000_000, local: 300_000_000 }, depositCapNewlywed: null,
                 ltv: 0.8, ltvNewlywed: 0.8 },
    newlywed:  { name: "신혼부부전용 전세자금", incomeCap: 75_000_000, incomeCapTwoKids: 75_000_000, incomeCapNewlywed: 75_000_000,
                 limit: { capital: 250_000_000, local: 160_000_000 }, limitNewlywed: null,
                 depositCap: { capital: 400_000_000, local: 300_000_000 }, depositCapNewlywed: null,
                 ltv: 0.8, ltvNewlywed: 0.8 },
    newborn:   { name: "신생아 특례 버팀목", incomeCap: 130_000_000, incomeCapTwoKids: 130_000_000, incomeCapNewlywed: 130_000_000,
                 limit: { capital: 240_000_000, local: 240_000_000 }, limitNewlywed: null,
                 depositCap: { capital: 500_000_000, local: 400_000_000 }, depositCapNewlywed: null,
                 ltv: 0.8, ltvNewlywed: 0.8 },
  },
};

/**
 * 소득 구간 — 상한(원)과 그 구간의 기본금리. 상한이 없는 마지막 칸은 null(제한 없음).
 * DB(calc_rule)로 내보내는 값이라 Infinity 대신 null 을 쓴다.
 */
const JEONSE_INCOME_BRACKETS: Record<"general" | "youth" | "newlywed" | "newborn", { upTo: number | null; base: number }[]> = {
  general:  [{ upTo: 20_000_000, base: 2.5 }, { upTo: 40_000_000, base: 2.7 }, { upTo: 60_000_000, base: 3.0 }, { upTo: null, base: 3.3 }],
  youth:    [{ upTo: 20_000_000, base: 2.2 }, { upTo: 40_000_000, base: 2.5 }, { upTo: 60_000_000, base: 2.9 }, { upTo: null, base: 3.3 }],
  newlywed: [{ upTo: 20_000_000, base: 1.9 }, { upTo: 40_000_000, base: 2.2 }, { upTo: 60_000_000, base: 2.6 }, { upTo: null, base: 3.0 }],
  newborn:  [{ upTo: 20_000_000, base: 1.3 }, { upTo: 40_000_000, base: 1.6 }, { upTo: 60_000_000, base: 1.9 }, { upTo: 75_000_000, base: 2.2 },
             { upTo: 100_000_000, base: 2.55 }, { upTo: 130_000_000, base: 2.9 }, { upTo: 150_000_000, base: 3.25 },
             { upTo: 170_000_000, base: 3.6 }, { upTo: null, base: 4.0 }],
};

/** 보증금 구간 — 기본금리에 0.1%p씩 더한다 (일반·청년 3칸, 신혼·신생아 4칸). 마지막 칸 null 은 상한 없음 */
const JEONSE_DEPOSIT_BRACKETS: Record<"general" | "youth" | "newlywed" | "newborn", (number | null)[]> = {
  general: [50_000_000, 100_000_000, null],
  youth: [null],
  newlywed: [50_000_000, 100_000_000, 150_000_000, null],
  newborn: [50_000_000, 100_000_000, 150_000_000, null],
};

export function jeonseRate(
  product: "general" | "youth" | "newlywed" | "newborn",
  income: number,
  deposit: number,
  region: JeonseRegion = "capital",
  rules: JeonseRules = DEFAULT_CALC_RULES["jeonse-loan"]
): number {
  const brackets = rules.incomeBrackets[product];
  const bracket = brackets.find((b) => b.upTo === null || income <= b.upTo) ?? brackets[brackets.length - 1];
  const idx = rules.depositBrackets[product].findIndex((cap) => cap === null || deposit <= cap);
  const step = Math.max(0, idx);
  const rate = bracket.base + step * 0.1;
  return Math.round((rate - (region === "local" ? rules.localDiscount * 100 : 0)) * 100) / 100;
}

export interface JeonseInput {
  /** 임차보증금 */
  deposit: number;
  /** 부부합산 연소득 */
  income: number;
  region?: JeonseRegion;
  /** 혼인 7년 이내 */
  newlywed?: boolean;
  /** 만 19~34세 */
  youth?: boolean;
  /** 2자녀 이상 */
  twoKids?: boolean;
  /** 출산·입양 2년 이내 (2023.1.1 이후 출생아) */
  newborn?: boolean;
  /** 맞벌이 (신생아 특례 소득 기준 2억 원) */
  dualIncome?: boolean;
}

export interface JeonseProductResult {
  id: "general" | "youth" | "newlywed" | "newborn";
  name: string;
  eligible: boolean;
  /** 대상이 아닐 때 이유 */
  reason: string | null;
  limit: number;
  rate: number;
  monthlyInterest: number;
}

export function calcJeonse(
  { deposit, income, region = "capital", newlywed = false, youth = false, twoKids = false, newborn = false, dualIncome = false }: JeonseInput,
  rules: JeonseRules = DEFAULT_CALC_RULES["jeonse-loan"]
) {
  const p = rules.products;
  const results: JeonseProductResult[] = [];

  // 일반 버팀목 — 신혼·2자녀 이상이면 소득·한도·보증금·비율이 완화된다
  {
    const incomeCap = newlywed ? p.general.incomeCapNewlywed : twoKids ? p.general.incomeCapTwoKids : p.general.incomeCap;
    const limitCap = (newlywed || twoKids ? p.general.limitNewlywed! : p.general.limit)[region];
    const depCap = (newlywed || twoKids ? p.general.depositCapNewlywed! : p.general.depositCap)[region];
    const ltv = newlywed || twoKids ? p.general.ltvNewlywed : p.general.ltv;
    const limit = Math.min(limitCap, deposit * ltv);
    const reason = income > incomeCap ? `부부합산 연소득 ${Math.round(incomeCap / 10_000)}만 원 초과`
      : deposit > depCap ? `임차보증금 ${Math.round(depCap / 100_000_000 * 10) / 10}억 원 초과` : null;
    const rate = jeonseRate("general", income, deposit, region, rules);
    results.push({ id: "general", name: p.general.name, eligible: reason === null && limit > 0, reason, limit, rate, monthlyInterest: Math.round((limit * rate) / 100 / 12) });
  }

  // 청년전용 — 만 19~34세
  {
    const limit = Math.min(p.youth.limit[region], deposit * p.youth.ltv);
    const reason = !youth ? `만 ${rules.youthAgeMin}~${rules.youthAgeMax}세만 신청 가능`
      : income > p.youth.incomeCap ? `부부합산 연소득 ${Math.round(p.youth.incomeCap / 10_000)}만 원 초과`
      : deposit > p.youth.depositCap[region] ? `임차보증금 ${Math.round(p.youth.depositCap[region] / 100_000_000 * 10) / 10}억 원 초과` : null;
    const rate = jeonseRate("youth", income, deposit, region, rules);
    results.push({ id: "youth", name: p.youth.name, eligible: reason === null && limit > 0, reason, limit, rate, monthlyInterest: Math.round((limit * rate) / 100 / 12) });
  }

  // 신혼부부전용 — 혼인 7년 이내
  {
    const limit = Math.min(p.newlywed.limit[region], deposit * p.newlywed.ltv);
    const reason = !newlywed ? "혼인 7년 이내(또는 3개월 안에 결혼 예정)만 신청 가능"
      : income > p.newlywed.incomeCap ? `부부합산 연소득 ${Math.round(p.newlywed.incomeCap / 10_000)}만 원 초과`
      : deposit > p.newlywed.depositCap[region] ? `임차보증금 ${Math.round(p.newlywed.depositCap[region] / 100_000_000 * 10) / 10}억 원 초과` : null;
    const rate = jeonseRate("newlywed", income, deposit, region, rules);
    results.push({ id: "newlywed", name: p.newlywed.name, eligible: reason === null && limit > 0, reason, limit, rate, monthlyInterest: Math.round((limit * rate) / 100 / 12) });
  }

  // 신생아 특례 버팀목 — 출산·입양 2년 이내
  {
    const incomeCap = dualIncome ? 200_000_000 : p.newborn.incomeCap;
    const limit = Math.min(p.newborn.limit[region], deposit * p.newborn.ltv);
    const reason = !newborn ? "출산·입양 2년 이내(2023.1.1 이후 출생아)만 신청 가능"
      : income > incomeCap ? `부부합산 연소득 ${Math.round(incomeCap / 10_000)}만 원 초과`
      : deposit > p.newborn.depositCap[region] ? `임차보증금 ${Math.round(p.newborn.depositCap[region] / 100_000_000 * 10) / 10}억 원 초과` : null;
    const rate = jeonseRate("newborn", income, deposit, region, rules);
    results.push({ id: "newborn", name: p.newborn.name, eligible: reason === null && limit > 0, reason, limit, rate, monthlyInterest: Math.round((limit * rate) / 100 / 12) });
  }

  const eligible = results.filter((r) => r.eligible);
  const best = eligible.length ? eligible.reduce((a, b) => (b.monthlyInterest < a.monthlyInterest ? b : a)) : null;
  const worst = eligible.length ? eligible.reduce((a, b) => (b.monthlyInterest > a.monthlyInterest ? b : a)) : null;

  return { results, best, worst, saving: best && worst ? worst.monthlyInterest - best.monthlyInterest : 0 };
}

// ── 기준 중위소득 (복지 자격 진단) ─────────────────────────────
/**
 * 출처: 보건복지부 고시 제2025-135호(2026년 기준 중위소득), 국민기초생활 보장법 제6조·시행령 별표(급여별 선정기준),
 *       국민건강보험공단 2026년 보험료율 안내.
 *
 * 기준 중위소득은 매년 1월 고시로 바뀌고, 복지 자격 진단과 공고의 ‘중위소득 ○%’ 환산이 모두 이 표를 쓴다.
 * 건강보험료 역산(소득 추정)도 요율이 바뀌면 함께 고쳐야 하므로 같은 규칙 묶음에 둔다.
 *  - 소득 추정 = 월 건강보험료(근로자 부담) ÷ 근로자 부담률(건강보험료율의 절반)
 *  - 급여별 선정기준: 생계 32% · 의료 40% · 주거 48% · 교육 50%
 */
export const WELFARE = {
  year: MEDIAN_INCOME_YEAR,
  /** 가구원 수(1~7인)별 기준 중위소득 100% (월, 원) */
  baseMonthlyIncome: BASE_MONTHLY_INCOME,
  /** 8인 이상 1인 증가분 */
  householdIncrement: HOUSEHOLD_INCREMENT,
  /** 기초생활보장 급여별 선정기준(%) */
  benefitThresholds: BENEFIT_THRESHOLDS,
  /** 직장가입자 건강보험료율의 근로자 부담분 (7.19% × 1/2, 2027년 동결) */
  healthInsuranceWorkerRate: 0.03595,
  /** 장기요양보험료율 (건강보험료의 13.90%, 2027년) */
  longTermCareRate: 0.139,
};

/** DB 규칙(welfare)을 반영한 기준 중위소득 100% 월액 — 표에 없는 8인 이상은 증가분으로 더한다 */
export function welfareBaseIncome(
  rules: { baseMonthlyIncome: Record<number, number>; householdIncrement: number },
  householdSize: number
): number {
  const size = Math.max(1, Math.floor(householdSize));
  const table = rules.baseMonthlyIncome;
  const seven = table[7] ?? table[6] ?? 0;
  if (size <= 7) return table[size] ?? seven;
  return seven + rules.householdIncrement * (size - 7);
}

// ── DB 갱신 규칙(calc_rule) ─────────────────────────────────────
/**
 * 계산기 법정 수치의 **기본값 묶음**. 화면(app/calculator/*)과 계산 함수는 이 값을 기본으로 쓰고,
 * Supabase `curated_pages`(kind = 'calc_rule', slug = 계산기 주소) 의 payload 로 일부만 덮어쓸 수 있다.
 *
 * 왜: 최저임금·보험료율·지원금 상한은 해마다 바뀌는데, 그때마다 코드를 고쳐 배포하지 않아도 되게 한다.
 *  - 기본값은 이 파일(코드)이다 → DB 가 비어 있거나 끊겨도 계산기는 그대로 동작한다.
 *  - DB 값은 모양이 맞는 칸만 반영한다(mergeCalcRule) → 잘못된 값이 들어와도 계산이 깨지지 않는다.
 *  - 배열은 기본값과 같은 길이·모양일 때만 반영된다(구간이 늘거나 줄면 코드 수정이 필요하다).
 *  - 상한이 없는 구간은 null 로 둔다(JSON 으로 내보낼 수 있게 Infinity 를 쓰지 않는다).
 *
 * 갱신: Claude Desktop 에서 curated_save([{kind: 'calc_rule', slug: 'unemployment', payload: {...}, verified_at: '오늘'}])
 *       → 웹은 5분(ISR) 뒤 새 수치로 계산한다.
 */
export const DEFAULT_CALC_RULES = {
  unemployment: {
    year: RULES_YEAR,
    minWageHourly: UNEMPLOYMENT.minWageHourly,
    dailyUpper: UNEMPLOYMENT.dailyUpper,
    rate: UNEMPLOYMENT.rate,
    lowerRate: UNEMPLOYMENT.lowerRate,
    benefitDays: BENEFIT_DAYS,
  },
  "parental-leave": {
    year: RULES_YEAR,
    lower: LEAVE_LOWER,
    standard: LEAVE_STANDARD,
    both: LEAVE_BOTH,
    maxMonths: LEAVE_MAX_MONTHS,
    maxMonthsExtended: LEAVE_MAX_MONTHS_EXTENDED,
  },
  "health-insurance": {
    year: RULES_YEAR,
    ...INSURANCE,
  },
  "earned-income": {
    ...EARNED_INCOME,
  },
  "basic-pension": {
    year: RULES_YEAR,
    /** 금액(기준연금액·선정기준액)이 몇 년 고시인지 — 2027년 고시가 나오기 전까지 2026 */
    amountYear: 2026,
    ...BASIC_PENSION,
  },
  welfare: {
    ...WELFARE,
  },
  "jeonse-loan": {
    year: RULES_YEAR,
    ...JEONSE,
    incomeBrackets: JEONSE_INCOME_BRACKETS,
    depositBrackets: JEONSE_DEPOSIT_BRACKETS,
  },
  /** 퇴직금·퇴직소득세 — 계산식(공제·세율표)은 코드에 있고, 화면에 쓰는 기준연도만 DB 로 바꿀 수 있다 */
  severance: {
    year: RULES_YEAR,
  },
};

export type CalcRules = typeof DEFAULT_CALC_RULES;
export type CalcRuleSlug = keyof CalcRules;
export type UnemploymentRules = CalcRules["unemployment"];
export type ParentalLeaveRules = CalcRules["parental-leave"];
export type InsuranceRules = CalcRules["health-insurance"];
export type EarnedIncomeRules = CalcRules["earned-income"];
export type BasicPensionRules = CalcRules["basic-pension"];
export type WelfareRules = CalcRules["welfare"];
export type JeonseRules = CalcRules["jeonse-loan"];

/** DB 에 넣을 수 있는 계산기 규칙의 slug 목록 (= /calculator/<slug>) */
export const CALC_RULE_SLUGS = Object.keys(DEFAULT_CALC_RULES) as CalcRuleSlug[];

/** DB 행(calc_rule)과 시드에 쓰는 설명 — 제목·한 줄·설명·확인일·공식 출처 */
export const CALC_RULE_META: Record<CalcRuleSlug, { title: string; short: string; description: string; verifiedAt: string; sourceUrls: string[] }> = {
  unemployment: {
    title: "실업급여(구직급여) 법정 수치",
    short: "최저임금·구직급여 상한·하한·수급일수",
    description: "실업급여 계산기가 쓰는 법정 수치 — 최저시급, 구직급여 하루 상한, 평균임금 대비 지급률, 하한률, 피보험기간별 수급일수.",
    verifiedAt: RULES_CHECKED_AT,
    sourceUrls: ["https://www.minimumwage.go.kr", "https://www.work24.go.kr"],
  },
  "parental-leave": {
    title: "육아휴직 급여 법정 수치",
    short: "월별 지급률·상한·하한·최대 기간",
    description: "육아휴직 급여 계산기가 쓰는 법정 수치 — 구간별 지급률과 상한, 최소 지급액, 6+6 부모육아휴직제 상한, 최대 기간.",
    verifiedAt: RULES_CHECKED_AT,
    sourceUrls: ["https://www.work24.go.kr", "https://www.moel.go.kr"],
  },
  "health-insurance": {
    title: "4대 보험 요율",
    short: "건강보험·장기요양·고용보험·국민연금 요율과 기준소득월액",
    description: "건강보험료 계산기가 쓰는 요율 — 건강보험료율, 장기요양보험료율, 고용보험 근로자 부담, 국민연금 요율과 기준소득월액 상·하한.",
    verifiedAt: RULES_CHECKED_AT,
    sourceUrls: ["https://www.nhis.or.kr"],
  },
  "earned-income": {
    title: "근로장려금 산정 기준",
    short: "가구유형별 소득·재산 기준과 최대 지급액",
    description: "근로장려금 계산기가 쓰는 기준 — 가구유형별 총소득 기준금액·최대 지급액·점증/평탄/점감 구간, 재산 상한과 감액률, 최소 지급 규칙.",
    verifiedAt: GROWTH_CHECKED_AT,
    sourceUrls: ["https://www.nts.go.kr"],
  },
  "basic-pension": {
    title: "기초연금 기준",
    short: "기준연금액·선정기준액·소득환산율",
    description: "기초연금 계산기가 쓰는 기준 — 2026년 기준연금액과 선정기준액, 근로소득 공제, 금융재산 공제, 재산의 소득환산율, 지역별 기본재산액, 감액률.",
    verifiedAt: GROWTH_CHECKED_AT,
    sourceUrls: ["https://www.mohw.go.kr", "https://www.bokjiro.go.kr"],
  },
  "jeonse-loan": {
    title: "전세자금대출 금리·한도",
    short: "버팀목·청년·신혼부부·신생아 특례 조건과 금리 구간",
    description: "전세대출 계산기가 쓰는 기준 — 상품별 소득·보증금·한도·LTV, 소득·보증금 구간별 기본금리, 지방 금리 인하폭, 청년 나이와 순자산 상한.",
    verifiedAt: GROWTH_CHECKED_AT,
    sourceUrls: ["https://nhuf.molit.go.kr"],
  },
  welfare: {
    title: "기준 중위소득·급여 선정기준",
    short: "가구원수별 기준 중위소득과 생계·의료·주거·교육급여 기준",
    description: "복지 자격 진단 계산기가 쓰는 기준 — 가구원수별 기준 중위소득(1~7인)과 8인 이상 증가분, 급여별 선정기준(%), 건강보험료 역산에 쓰는 근로자 부담률·장기요양보험료율.",
    verifiedAt: RULES_CHECKED_AT,
    sourceUrls: ["https://www.mohw.go.kr", "https://www.bokjiro.go.kr"],
  },
  severance: {
    title: "퇴직금 기준연도",
    short: "퇴직금·퇴직소득세 계산기의 기준연도",
    description: "퇴직금 계산기 화면에 쓰는 기준연도. 공제·세율표는 소득세법 개정 시 코드(lib/calc-rules.ts)를 고쳐야 한다.",
    verifiedAt: RULES_CHECKED_AT,
    sourceUrls: ["https://www.moel.go.kr", "https://www.nts.go.kr"],
  },
};

/**
 * DB 에 적힌 확인일(`curated_pages.verified_at`) 문자열 → YYYY-MM-DD. 비었거나 모양이 틀리면 null.
 * (2026-12-06 — 화면·llms.txt·사이트맵의 '최종 확인일'이 실제 확인일을 따라가게 하려고 만든 순수 함수)
 */
export function verifiedDate(value: unknown): string | null {
  const s = typeof value === "string" ? value.trim() : "";
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  return m ? m[1] : null;
}

/**
 * 계산기 하나에 보여 줄 확인일 — ① DB(calc_rule.verified_at) ② 가이드가 적은 확인일 ③ 코드 기본값.
 * DB 가 비어 있거나 빌드처럼 DB 에 못 붙는 환경에서는 예전처럼 코드 값이 나간다.
 */
export function pickVerifiedAt(dbAt: unknown, slug: string, guideAt?: string): string {
  return verifiedDate(dbAt) ?? guideAt ?? CALC_RULE_META[slug as CalcRuleSlug]?.verifiedAt ?? RULES_CHECKED_AT;
}

/** 여러 확인일 중 가장 최근 날짜 — 하나도 못 읽으면 코드 기본 확인일 */
export function latestVerifiedAt(values: Iterable<unknown>): string {
  const dates = [...values]
    .map(verifiedDate)
    .filter((d): d is string => !!d)
    .sort();
  return dates.length ? dates[dates.length - 1] : RULES_CHECKED_AT;
}

/**
 * DB payload(부분 덮어쓰기)를 기본값에 병합한다.
 * 기본값의 모양을 틀로 삼아 **있는 칸만** 바꾸고, 타입이 틀린 값·모르는 칸은 버린다.
 */
export function mergeCalcRule<S extends CalcRuleSlug>(slug: S, payload: unknown): CalcRules[S] {
  if (isStaleCalcPayload(slug, payload)) return DEFAULT_CALC_RULES[slug];
  return mergeShape(DEFAULT_CALC_RULES[slug], payload) as CalcRules[S];
}

/**
 * DB payload 가 지난 해 값인지 — payload.year 가 코드 기본값의 year 보다 작으면 true.
 *
 * 왜: 운영 DB(curated_pages calc_rule)에는 2026년 값이 year: 2026 으로 들어 있다. 코드만 2027년으로 바꾸면
 * DB 값이 다시 덮어써 화면이 2026년 숫자로 남는다(2026-12-20). 지난 해 행은 무시하고 코드 값을 쓰고,
 * DB 를 새 해 값(year 포함)으로 고치면 그때부터 다시 DB 가 이긴다.
 * year 칸이 없는 규칙(근로장려금)이나 year 가 없는 payload 는 예전처럼 병합한다.
 */
export function isStaleCalcPayload(slug: CalcRuleSlug, payload: unknown): boolean {
  const base = DEFAULT_CALC_RULES[slug] as { year?: unknown };
  if (typeof base.year !== "number") return false;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return false;
  const year = (payload as { year?: unknown }).year;
  return typeof year === "number" && year < base.year;
}

/** 기본값 전체에 DB 행들을 차례로 덮어쓴 사본 — 화면·계산에 넘기는 값 */
export function mergeCalcRules(overrides: Partial<Record<string, unknown>> = {}): CalcRules {
  const out: Record<string, unknown> = {};
  for (const slug of CALC_RULE_SLUGS) {
    out[slug] = mergeCalcRule(slug, overrides[slug]);
  }
  return out as CalcRules;
}

function mergeShape<T>(base: T, override: unknown): T {
  if (override === null || override === undefined) return base;
  if (typeof base === "number") {
    return (typeof override === "number" && Number.isFinite(override) ? override : base) as T;
  }
  if (typeof base === "string" || typeof base === "boolean") {
    return (typeof override === typeof base ? override : base) as T;
  }
  if (Array.isArray(base)) {
    if (!Array.isArray(override)) return base;
    return base.map((item, i) => (i < override.length ? mergeShape(item, override[i]) : item)) as T;
  }
  if (base && typeof base === "object") {
    if (typeof override !== "object" || Array.isArray(override)) return base;
    const src = override as Record<string, unknown>;
    const srcKeys = new Set(Object.keys(src));
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(base as Record<string, unknown>)) {
      out[k] = srcKeys.has(k) ? mergeShape(v, src[k]) : v;
    }
    return out as T;
  }
  return base;
}
