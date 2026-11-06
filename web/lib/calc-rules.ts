/**
 * 생활 계산기 법정 수치와 계산식 — 한 곳에서 관리한다.
 *
 * 화면(app/calculator/*)·해설 사례(lib/calc-guides.ts)·테스트가 모두 이 함수를 쓴다.
 * 새 연도로 바꿀 때: 아래 수치를 고시대로 고치고, PREV 에 직전 연도 값을 옮기고,
 * lib/seo.ts 의 CALC_BASE_YEAR 를 올린다. (확인일 RULES_CHECKED_AT 도 함께)
 *
 * 출처 (2026-11-05 확인)
 *  - 최저임금 10,320원: 고용노동부 고시 제2025-47호 (2026.1.1~12.31)
 *  - 구직급여 상한 68,100원·하한 최저임금×80%×소정근로시간: 고용보험법 시행령 (2026.1.1 이후 이직자)
 *  - 건강보험료율 7.19%, 장기요양 0.9448%(건강보험료의 13.14%): 국민건강보험공단 2026년 안내
 *  - 국민연금 9.5%(2026~ 매년 0.5%p 인상), 기준소득월액 41만~659만 원: 보건복지부 고시 제2026-31호 (2026.7~2027.6)
 *  - 육아휴직 급여: 고용보험법 시행령 (2025.1.1 시행, 2026년 동일)
 *  - 퇴직소득세: 소득세법 제48조·제55조 (근속연수공제 2023.1.1 이후 퇴직분)
 */

export const RULES_YEAR = 2026;
export const RULES_CHECKED_AT = "2026-11-05";

// ── 실업급여(구직급여) ─────────────────────────────────────
export const UNEMPLOYMENT = {
  minWageHourly: 10_320,
  dailyUpper: 68_100,
  /** 구직급여 = 평균임금(일) × 60% */
  rate: 0.6,
  /** 하한 = 최저임금 × 80% × 1일 소정근로시간 */
  lowerRate: 0.8,
};
export const UNEMPLOYMENT_PREV = { year: 2025, minWageHourly: 10_030, dailyUpper: 66_000 };

/** [피보험기간 상한(년, 미만), 50세 미만, 50세 이상·장애인] */
export const BENEFIT_DAYS: [number, number, number][] = [
  [1, 120, 120],
  [3, 150, 180],
  [5, 180, 210],
  [10, 210, 240],
  [Infinity, 240, 270],
];

/** 하한 = 최저임금 × 80% × 소정근로시간. 시간은 4~8 (4시간 이하는 4시간으로, 8시간 초과도 8시간으로) */
export function unemploymentLower(dailyHours = 8, minWage = UNEMPLOYMENT.minWageHourly): number {
  const h = Math.min(8, Math.max(4, dailyHours));
  return Math.round(minWage * UNEMPLOYMENT.lowerRate * h);
}

export function benefitDays(insuredYears: number, over50: boolean): number {
  for (const [limit, under, over] of BENEFIT_DAYS) {
    if (insuredYears < limit) return over50 ? over : under;
  }
  return over50 ? 270 : 240;
}

export interface UnemploymentInput {
  /** 퇴직 전 3개월 평균 월급(세전) */
  monthlyWage: number;
  insuredYears: number;
  over50: boolean;
  /** 1일 소정근로시간 (전일제 8) */
  dailyHours?: number;
}

export function calcUnemployment({ monthlyWage, insuredYears, over50, dailyHours = 8 }: UnemploymentInput) {
  // 평균임금(일) = 퇴직 전 3개월 임금 총액 ÷ 그 기간 일수(약 91일)
  const avgDailyWage = (monthlyWage * 3) / 91;
  const rawDaily = avgDailyWage * UNEMPLOYMENT.rate;
  const lower = unemploymentLower(dailyHours);
  const dailyBenefit = Math.round(Math.min(UNEMPLOYMENT.dailyUpper, Math.max(lower, rawDaily)));
  const days = benefitDays(insuredYears, over50);
  return {
    avgDailyWage,
    rawDaily,
    lower,
    dailyBenefit,
    days,
    total: dailyBenefit * days,
    monthly: dailyBenefit * 30,
    isUpper: rawDaily >= UNEMPLOYMENT.dailyUpper,
    isLower: rawDaily <= lower,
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

function leaveSegmentFor(month: number, both: boolean): LeaveSegment {
  if (both && month <= 6) return LEAVE_BOTH[month - 1];
  if (month <= 3) return LEAVE_STANDARD[0];
  if (month <= 6) return LEAVE_STANDARD[1];
  return LEAVE_STANDARD[2];
}

/** 월별 육아휴직 급여 — 통상임금 × 지급률을 상·하한 사이로 */
export function calcParentalLeave(monthlyOrdinaryWage: number, months: number, both = false) {
  const m = Math.max(0, Math.min(Math.floor(months), LEAVE_MAX_MONTHS_EXTENDED));
  const rows = Array.from({ length: m }, (_, i) => {
    const seg = leaveSegmentFor(i + 1, both);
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
  /** 장기요양보험료 = 건강보험료 × 13.14% (소득 대비 0.9448%) */
  longTermOfHealth: 0.1314,
  /** 고용보험 실업급여분 근로자 부담 */
  employWorker: 0.009,
  /** 국민연금 (노사 합산) */
  pension: 0.095,
  /** 국민연금 기준소득월액 (2026.7~2027.6) */
  pensionFloor: 410_000,
  pensionCap: 6_590_000,
};
export const INSURANCE_PREV = {
  year: 2025,
  health: 0.0709,
  longTermOfHealth: 0.1295,
  pension: 0.09,
  pensionCap: 6_370_000,
};

/** 원 단위 아래는 버린다 (보험료 고지 방식과 같게 10원 미만 절사) */
const floor10 = (n: number) => Math.floor(Math.round(n) / 10) * 10; // 부동소수 오차(26999.99…) 방지로 원 단위 반올림 후 절사

export function calcInsurance(monthlyPay: number) {
  const healthTotal = floor10(monthlyPay * INSURANCE.health);
  const healthWorker = floor10(healthTotal / 2);
  const ltTotal = floor10(healthTotal * INSURANCE.longTermOfHealth);
  const ltWorker = floor10(ltTotal / 2);
  const employWorker = floor10(monthlyPay * INSURANCE.employWorker);
  const pensionBase = Math.min(INSURANCE.pensionCap, Math.max(INSURANCE.pensionFloor, monthlyPay));
  const pensionWorker = floor10((pensionBase * INSURANCE.pension) / 2);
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
