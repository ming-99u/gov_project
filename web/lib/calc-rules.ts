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
 *
 * 추가 (2026-11-18 확인)
 *  - 근로장려금: 조세특례제한법 제100조의3·제100조의5·제100조의7, 시행령 별표(산정표), 국세청 2026.4.30 보도자료 (2025년 귀속분)
 *  - 기초연금: 기초연금법 제5조~제8조, 시행령 제10조·제11조, 보건복지부고시 제2026-156호 (2026년 선정기준액 247만·395.2만 원, 기준연금액 349,700원)
 *  - 전세대출: 주택도시기금 버팀목·청년·신혼부부·신생아 특례 상품안내 (2026.10 고시 변동금리), 국토교통부 2025.2.23 보도자료
 */

export const RULES_YEAR = 2026;
export const RULES_CHECKED_AT = "2026-11-05";
/** 2026-11-18 추가한 계산기(근로장려금·기초연금·전세대출)의 법정 기준 확인일 */
export const GROWTH_CHECKED_AT = "2026-11-18";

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

export function calcEarnedIncome({ household, grossPay, assets = 0, late = false }: EarnedIncomeInput) {
  const cap = EARNED_INCOME.incomeCap[household];
  const max = EARNED_INCOME.maxAmount[household];
  const riseEnd = EARNED_INCOME.riseEnd[household];
  const flatEnd = EARNED_INCOME.flatEnd[household];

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
  const assetQualified = assets < EARNED_INCOME.assetCap;
  const assetCut = assets >= EARNED_INCOME.assetCutStart ? EARNED_INCOME.assetCutRate : 1;
  const lateCut = late ? EARNED_INCOME.lateRate : 1;

  // 10원 미만 버림 (돈표·실무 처리와 같게)
  const floor10 = (n: number) => Math.floor(Math.round(n) / 10) * 10;
  let amount = floor10(raw * assetCut * lateCut);
  if (amount < EARNED_INCOME.minAmount) {
    amount = 0;
  } else if (step === "rise" && amount < EARNED_INCOME.riseFloor) {
    amount = EARNED_INCOME.riseFloor;
  } else if (step === "fall" && amount < EARNED_INCOME.fallFloor) {
    amount = EARNED_INCOME.fallFloor;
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

export function calcBasicPension({
  household,
  workIncome = 0,
  otherIncome = 0,
  generalAssets = 0,
  financialAssets = 0,
  debt = 0,
  area = "metro",
  nationalPension = 0,
}: BasicPensionInput) {
  const select = household === "couple" ? BASIC_PENSION.selectCouple : BASIC_PENSION.selectSingle;
  const base = household === "couple" ? BASIC_PENSION.baseAmount * BASIC_PENSION.coupleRate : BASIC_PENSION.baseAmount;
  const full = household === "couple" ? base * 2 : base; // 부부 합계 상한

  const workAssessed = Math.round(Math.max(0, workIncome - BASIC_PENSION.workDeduction) * BASIC_PENSION.workRate);
  const generalRemain = Math.max(0, generalAssets - BASIC_PENSION.baseProperty[area]);
  const financialRemain = Math.max(0, financialAssets - BASIC_PENSION.financialDeduction);
  const propertyRemain = Math.max(0, generalRemain + financialRemain - Math.max(0, debt));
  const propertyConverted = Math.round((propertyRemain * BASIC_PENSION.conversionRate) / 12);

  const assessed = Math.round(workAssessed + otherIncome + propertyConverted);
  const qualified = assessed <= select;

  // 소득역전방지 감액 — 소득인정액 + 급여가 선정기준액을 넘지 않게
  const room = Math.max(0, select - assessed);
  const floor = full * (household === "couple" ? BASIC_PENSION.antiInversionCouple : BASIC_PENSION.antiInversionSingle);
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
    pensionLinkRisk: nationalPension > BASIC_PENSION.baseAmount * BASIC_PENSION.pensionLinkStart,
    pensionLinkThreshold: Math.round(BASIC_PENSION.baseAmount * BASIC_PENSION.pensionLinkStart),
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

/** 소득 구간 — 상한(원)과 그 구간의 기본금리 */
const JEONSE_INCOME_BRACKETS: Record<"general" | "youth" | "newlywed" | "newborn", { upTo: number; base: number }[]> = {
  general:  [{ upTo: 20_000_000, base: 2.5 }, { upTo: 40_000_000, base: 2.7 }, { upTo: 60_000_000, base: 3.0 }, { upTo: Infinity, base: 3.3 }],
  youth:    [{ upTo: 20_000_000, base: 2.2 }, { upTo: 40_000_000, base: 2.5 }, { upTo: 60_000_000, base: 2.9 }, { upTo: Infinity, base: 3.3 }],
  newlywed: [{ upTo: 20_000_000, base: 1.9 }, { upTo: 40_000_000, base: 2.2 }, { upTo: 60_000_000, base: 2.6 }, { upTo: Infinity, base: 3.0 }],
  newborn:  [{ upTo: 20_000_000, base: 1.3 }, { upTo: 40_000_000, base: 1.6 }, { upTo: 60_000_000, base: 1.9 }, { upTo: 75_000_000, base: 2.2 },
             { upTo: 100_000_000, base: 2.55 }, { upTo: 130_000_000, base: 2.9 }, { upTo: 150_000_000, base: 3.25 },
             { upTo: 170_000_000, base: 3.6 }, { upTo: Infinity, base: 4.0 }],
};

/** 보증금 구간 — 기본금리에 0.1%p씩 더한다 (일반·청년 3칸, 신혼·신생아 4칸) */
const JEONSE_DEPOSIT_BRACKETS: Record<"general" | "youth" | "newlywed" | "newborn", number[]> = {
  general: [50_000_000, 100_000_000, Infinity],
  youth: [Infinity],
  newlywed: [50_000_000, 100_000_000, 150_000_000, Infinity],
  newborn: [50_000_000, 100_000_000, 150_000_000, Infinity],
};

export function jeonseRate(product: "general" | "youth" | "newlywed" | "newborn", income: number, deposit: number, region: JeonseRegion = "capital"): number {
  const bracket = JEONSE_INCOME_BRACKETS[product].find((b) => income <= b.upTo) ?? JEONSE_INCOME_BRACKETS[product].slice(-1)[0];
  const idx = JEONSE_DEPOSIT_BRACKETS[product].findIndex((cap) => deposit <= cap);
  const step = Math.max(0, idx);
  const rate = bracket.base + step * 0.1;
  return Math.round((rate - (region === "local" ? JEONSE.localDiscount * 100 : 0)) * 100) / 100;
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

export function calcJeonse({ deposit, income, region = "capital", newlywed = false, youth = false, twoKids = false, newborn = false, dualIncome = false }: JeonseInput) {
  const p = JEONSE.products;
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
    const rate = jeonseRate("general", income, deposit, region);
    results.push({ id: "general", name: p.general.name, eligible: reason === null && limit > 0, reason, limit, rate, monthlyInterest: Math.round((limit * rate) / 100 / 12) });
  }

  // 청년전용 — 만 19~34세
  {
    const limit = Math.min(p.youth.limit[region], deposit * p.youth.ltv);
    const reason = !youth ? `만 ${JEONSE.youthAgeMin}~${JEONSE.youthAgeMax}세만 신청 가능`
      : income > p.youth.incomeCap ? `부부합산 연소득 ${Math.round(p.youth.incomeCap / 10_000)}만 원 초과`
      : deposit > p.youth.depositCap[region] ? `임차보증금 ${Math.round(p.youth.depositCap[region] / 100_000_000 * 10) / 10}억 원 초과` : null;
    const rate = jeonseRate("youth", income, deposit, region);
    results.push({ id: "youth", name: p.youth.name, eligible: reason === null && limit > 0, reason, limit, rate, monthlyInterest: Math.round((limit * rate) / 100 / 12) });
  }

  // 신혼부부전용 — 혼인 7년 이내
  {
    const limit = Math.min(p.newlywed.limit[region], deposit * p.newlywed.ltv);
    const reason = !newlywed ? "혼인 7년 이내(또는 3개월 안에 결혼 예정)만 신청 가능"
      : income > p.newlywed.incomeCap ? `부부합산 연소득 ${Math.round(p.newlywed.incomeCap / 10_000)}만 원 초과`
      : deposit > p.newlywed.depositCap[region] ? `임차보증금 ${Math.round(p.newlywed.depositCap[region] / 100_000_000 * 10) / 10}억 원 초과` : null;
    const rate = jeonseRate("newlywed", income, deposit, region);
    results.push({ id: "newlywed", name: p.newlywed.name, eligible: reason === null && limit > 0, reason, limit, rate, monthlyInterest: Math.round((limit * rate) / 100 / 12) });
  }

  // 신생아 특례 버팀목 — 출산·입양 2년 이내
  {
    const incomeCap = dualIncome ? 200_000_000 : p.newborn.incomeCap;
    const limit = Math.min(p.newborn.limit[region], deposit * p.newborn.ltv);
    const reason = !newborn ? "출산·입양 2년 이내(2023.1.1 이후 출생아)만 신청 가능"
      : income > incomeCap ? `부부합산 연소득 ${Math.round(incomeCap / 10_000)}만 원 초과`
      : deposit > p.newborn.depositCap[region] ? `임차보증금 ${Math.round(p.newborn.depositCap[region] / 100_000_000 * 10) / 10}억 원 초과` : null;
    const rate = jeonseRate("newborn", income, deposit, region);
    results.push({ id: "newborn", name: p.newborn.name, eligible: reason === null && limit > 0, reason, limit, rate, monthlyInterest: Math.round((limit * rate) / 100 / 12) });
  }

  const eligible = results.filter((r) => r.eligible);
  const best = eligible.length ? eligible.reduce((a, b) => (b.monthlyInterest < a.monthlyInterest ? b : a)) : null;
  const worst = eligible.length ? eligible.reduce((a, b) => (b.monthlyInterest > a.monthlyInterest ? b : a)) : null;

  return { results, best, worst, saving: best && worst ? worst.monthlyInterest - best.monthlyInterest : 0 };
}
