/**
 * 월급·세금 계산기 3종의 계산식 — 연봉 실수령액 · 주휴수당·알바 월급 · 연말정산 환급 예상 (2026-12-20 추가).
 *
 * 화면(app/calculator/salary · weekly-holiday-pay · year-end-tax)·해설(lib/calc-guides.ts)·테스트가 이 함수를 쓴다.
 * 4대 보험 요율과 최저임금은 lib/calc-rules.ts(+DB calc_rule)의 값을 인자로 받는다 — 같은 숫자를 두 군데 두지 않는다.
 *
 * 세법 출처 (소득세법, 2026년 귀속 기준 — 2027년 1~2월 연말정산)
 *  - 근로소득공제 제47조: 500만 이하 70%, 1,500만 이하 350만+40%, 4,500만 이하 750만+15%, 1억 이하 1,200만+5%,
 *    1억 초과 1,475만+2% (한도 2,000만)
 *  - 기본공제 제50조: 1명당 150만 원 / 연금보험료공제 제51조의3 / 보험료 특별소득공제 제52조
 *  - 기본세율 제55조: lib/calc-rules.ts basicIncomeTax
 *  - 근로소득세액공제 제59조: 산출세액 130만 이하 55%, 초과 71.5만+30%. 한도 총급여 3,300만 이하 74만,
 *    7,000만 이하 max(66만, 74만−(총급여−3,300만)×0.8%), 1.2억 이하 max(50만, 66만−(총급여−7,000만)×1/2),
 *    1.2억 초과 max(20만, 50만−(총급여−1.2억)×1/2)
 *  - 자녀세액공제 제59조의2: 1명 25만, 2명 55만, 3명부터 1명당 40만 더 (2025년 귀속부터)
 *  - 연금계좌세액공제 제59조의3: 한도 900만(연금저축 600만), 총급여 5,500만 이하 15%·초과 12%
 *  - 특별세액공제 제59조의4: 보장성보험 12%(한도 100만), 의료비 총급여 3% 초과분 15%(일반 한도 700만), 교육비 15%,
 *    셋 다 없으면 표준세액공제 13만 원
 *  - 월세세액공제 조세특례제한법 제95조의2: 총급여 8,000만 이하, 한도 1,000만, 5,500만 이하 17%·초과 15%
 *  - 신용카드 등 소득공제 조특법 제126조의2: 총급여 25% 초과분, 신용카드 15%·체크카드·현금영수증 30%.
 *    기본 한도 300만(총급여 7,000만 초과 250만), 2026년 귀속부터 자녀 수에 따라 7,000만 이하 350만·400만,
 *    초과 275만·300만 (국세청 2026.12.16 안내)
 *
 * 모두 '예상'이다 — 실제 원천징수는 국세청 근로소득 간이세액표로, 실제 환급액은 회사 연말정산 결과로 정해진다.
 */
import { basicIncomeTax, type InsuranceRules } from "./calc-rules";

/** 10원 미만 버림 (원천징수·보험료 실무와 같게) — 부동소수 오차를 막으려 원 단위 반올림 뒤 버린다 */
const floor10 = (n: number) => Math.floor(Math.round(n) / 10) * 10;

// ── 공통 세액 계산 ───────────────────────────────────────────

/** 근로소득공제 (총급여 → 공제액, 한도 2,000만) */
export function earnedIncomeDeduction(totalPay: number): number {
  const p = Math.max(0, totalPay);
  let d: number;
  if (p <= 5_000_000) d = p * 0.7;
  else if (p <= 15_000_000) d = 3_500_000 + (p - 5_000_000) * 0.4;
  else if (p <= 45_000_000) d = 7_500_000 + (p - 15_000_000) * 0.15;
  else if (p <= 100_000_000) d = 12_000_000 + (p - 45_000_000) * 0.05;
  else d = 14_750_000 + (p - 100_000_000) * 0.02;
  return Math.min(20_000_000, Math.floor(d));
}

/** 근로소득세액공제 — 산출세액과 총급여로 정해진 한도 중 작은 값 */
export function earnedIncomeTaxCredit(calculatedTax: number, totalPay: number): number {
  const raw = calculatedTax <= 1_300_000 ? calculatedTax * 0.55 : 715_000 + (calculatedTax - 1_300_000) * 0.3;
  let cap: number;
  if (totalPay <= 33_000_000) cap = 740_000;
  else if (totalPay <= 70_000_000) cap = Math.max(660_000, 740_000 - (totalPay - 33_000_000) * 0.008);
  else if (totalPay <= 120_000_000) cap = Math.max(500_000, 660_000 - (totalPay - 70_000_000) / 2);
  else cap = Math.max(200_000, 500_000 - (totalPay - 120_000_000) / 2);
  return Math.floor(Math.min(raw, cap));
}

/** 자녀세액공제 — 1명 25만, 2명 55만, 3명부터 1명당 40만 원 더 */
export function childTaxCredit(children: number): number {
  const n = Math.max(0, Math.floor(children));
  if (n === 0) return 0;
  if (n === 1) return 250_000;
  return 550_000 + (n - 2) * 400_000;
}

/** 신용카드 등 소득공제 한도 (2026년 귀속) — 총급여 7,000만 원 기준, 자녀 수로 늘어난다 */
export function cardDeductionLimit(totalPay: number, children = 0): number {
  const over = totalPay > 70_000_000;
  const kids = Math.max(0, Math.floor(children));
  if (over) return kids >= 2 ? 3_000_000 : kids === 1 ? 2_750_000 : 2_500_000;
  return kids >= 2 ? 4_000_000 : kids === 1 ? 3_500_000 : 3_000_000;
}

/**
 * 신용카드 등 소득공제 — 총급여의 25%를 넘게 쓴 부분만. 문턱은 공제율이 낮은 신용카드부터 채운다.
 * 전통시장·대중교통·문화비(추가 한도)는 넣지 않았다.
 */
export function cardDeduction(totalPay: number, credit: number, debit: number, children = 0): number {
  const threshold = totalPay * 0.25;
  const c = Math.max(0, credit);
  const d = Math.max(0, debit);
  if (c + d <= threshold) return 0;
  let amount: number;
  if (c >= threshold) amount = (c - threshold) * 0.15 + d * 0.3;
  else amount = (d - (threshold - c)) * 0.3;
  return Math.floor(Math.min(amount, cardDeductionLimit(totalPay, children)));
}

// ── 연봉 실수령액 ────────────────────────────────────────────

export interface SalaryInput {
  /** 연봉 (세전, 비과세 포함) */
  annualPay: number;
  /** 비과세 월액 (식대 등, 월 20만 원까지가 보통) */
  monthlyNonTaxable?: number;
  /** 기본공제 인원 — 본인 포함 */
  dependents?: number;
  /** 자녀세액공제 받는 자녀 수 */
  children?: number;
}

/**
 * 연봉 → 월 실수령액 (예상).
 * 소득세는 그해 세금을 1년 치로 계산해 12로 나눈다(근로소득공제·기본공제·4대 보험 공제·근로소득세액공제·자녀·표준세액공제).
 * 간이세액표도 같은 틀로 만든 표라 대체로 몇천 원 안쪽으로 맞지만, 표의 구간·반올림 때문에 조금 다를 수 있다.
 */
export function calcSalary(
  { annualPay, monthlyNonTaxable = 200_000, dependents = 1, children = 0 }: SalaryInput,
  rules: InsuranceRules
) {
  const monthlyGross = Math.max(0, annualPay) / 12;
  const nonTaxable = Math.min(Math.max(0, monthlyNonTaxable), monthlyGross);
  const monthlyTaxable = monthlyGross - nonTaxable;

  // 4대 보험 근로자 부담 (보수월액 = 과세 월급)
  const healthTotal = floor10(monthlyTaxable * rules.health);
  const health = floor10(healthTotal / 2);
  const longTerm = floor10(floor10(healthTotal * rules.longTermOfHealth) / 2);
  const employ = floor10(monthlyTaxable * rules.employWorker);
  const pensionBase = Math.min(rules.pensionCap, Math.max(rules.pensionFloor, monthlyTaxable));
  const pension = monthlyTaxable > 0 ? floor10((pensionBase * rules.pension) / 2) : 0;
  const insurance = health + longTerm + employ + pension;

  // 소득세 — 1년 치로 계산해 12로 나눈다
  const totalPay = monthlyTaxable * 12;
  const tax = yearIncomeTax({
    totalPay,
    dependents,
    children,
    pensionPaid: pension * 12,
    insurancePaid: (health + longTerm + employ) * 12,
  });
  const incomeTax = floor10(tax.determined / 12);
  const localTax = floor10(incomeTax * 0.1);
  const deductions = insurance + incomeTax + localTax;
  const monthlyNet = Math.round(monthlyGross - deductions);

  return {
    monthlyGross,
    monthlyTaxable,
    nonTaxable,
    health,
    longTerm,
    employ,
    pension,
    insurance,
    incomeTax,
    localTax,
    deductions,
    monthlyNet,
    annualNet: monthlyNet * 12,
    /** 세전 대비 실수령 비율 */
    ratio: monthlyGross > 0 ? monthlyNet / monthlyGross : 0,
  };
}

// ── 연간 소득세 (연봉 계산기·연말정산 계산기 공용) ─────────────────

export interface YearTaxInput {
  /** 총급여 (비과세 제외, 연) */
  totalPay: number;
  /** 기본공제 인원 — 본인 포함 */
  dependents?: number;
  /** 자녀세액공제 받는 자녀 수 */
  children?: number;
  /** 신용카드 공제 한도용 — 기본공제 받는 자녀 수 (없으면 children) */
  cardChildren?: number;
  /** 국민연금 본인 부담 (연) */
  pensionPaid?: number;
  /** 건강·장기요양·고용보험 본인 부담 (연) */
  insurancePaid?: number;
  /** 신용카드 사용액 (연) */
  creditCard?: number;
  /** 체크카드·현금영수증 사용액 (연) */
  debitCard?: number;
  /** 연금저축 납입액 (연) */
  pensionSavings?: number;
  /** IRP·퇴직연금 개인 납입액 (연) */
  irp?: number;
  /** 월세 (연, 무주택 세대주·총급여 8,000만 이하) */
  rent?: number;
  /** 보장성 보험료 (연) */
  lifeInsurance?: number;
  /** 의료비 (연) */
  medical?: number;
  /** 교육비 (연, 1명당 한도를 넘지 않는 금액) */
  education?: number;
}

export function yearIncomeTax({
  totalPay,
  dependents = 1,
  children = 0,
  cardChildren,
  pensionPaid = 0,
  insurancePaid = 0,
  creditCard = 0,
  debitCard = 0,
  pensionSavings = 0,
  irp = 0,
  rent = 0,
  lifeInsurance = 0,
  medical = 0,
  education = 0,
}: YearTaxInput) {
  const pay = Math.max(0, totalPay);
  const earnedDeduction = earnedIncomeDeduction(pay);
  const earnedIncome = Math.max(0, pay - earnedDeduction);
  const personal = 1_500_000 * Math.max(1, Math.floor(dependents));
  const card = cardDeduction(pay, creditCard, debitCard, cardChildren ?? children);

  // 세액공제 중 '표준세액공제와 바꾸는' 것들 (특별세액공제·월세)
  const insuranceCredit = Math.min(Math.max(0, lifeInsurance), 1_000_000) * 0.12;
  const medicalBase = Math.max(0, medical - pay * 0.03);
  const medicalCredit = Math.min(medicalBase, 7_000_000) * 0.15;
  const educationCredit = Math.max(0, education) * 0.15;
  const rentCredit = pay <= 80_000_000 ? Math.min(Math.max(0, rent), 10_000_000) * (pay <= 55_000_000 ? 0.17 : 0.15) : 0;

  // 연금계좌 — 연금저축 600만, 합계 900만
  const ps = Math.min(Math.max(0, pensionSavings), 6_000_000);
  const pensionAccount = Math.min(ps + Math.max(0, irp), 9_000_000);
  const pensionCredit = pensionAccount * (pay <= 55_000_000 ? 0.15 : 0.12);

  const childCredit = childTaxCredit(children);

  /** 보험료 특별소득공제·특별세액공제를 쓸 때와, 둘 다 빼고 표준세액공제 13만 원을 쓸 때 중 세금이 적은 쪽 */
  const compute = (itemized: boolean) => {
    const base = Math.max(0, earnedIncome - personal - Math.max(0, pensionPaid) - (itemized ? Math.max(0, insurancePaid) : 0) - card);
    const calculated = basicIncomeTax(base);
    const earnedCredit = earnedIncomeTaxCredit(calculated, pay);
    const special = itemized ? insuranceCredit + medicalCredit + educationCredit + rentCredit : 130_000;
    const credits = earnedCredit + childCredit + pensionCredit + special;
    const determined = Math.max(0, Math.floor(calculated - credits));
    return { base, calculated, earnedCredit, special, determined };
  };
  const a = compute(true);
  const b = compute(false);
  const best = b.determined < a.determined ? b : a;

  return {
    totalPay: pay,
    earnedDeduction,
    personal,
    card,
    taxBase: best.base,
    calculated: Math.floor(best.calculated),
    earnedCredit: best.earnedCredit,
    childCredit,
    pensionCredit: Math.floor(pensionCredit),
    specialCredit: Math.floor(best.special),
    usedStandard: best === b,
    /** 결정세액 (소득세, 지방소득세 별도) */
    determined: best.determined,
    localTax: Math.floor(best.determined * 0.1),
  };
}

// ── 연말정산 환급 예상 ────────────────────────────────────────

export interface YearEndInput extends YearTaxInput {
  /** 이미 낸 소득세 (원천징수 합계, 지방소득세 제외). 모르면 null — 간이 계산으로 추정한다 */
  prepaid?: number | null;
}

export function calcYearEnd(input: YearEndInput) {
  const tax = yearIncomeTax(input);
  // 낸 세금을 모르면 '카드·연금저축·월세 등 아무 공제도 없이 1년을 보냈다면' 의 세금으로 본다 — 원천징수가 이 틀이라서
  const estimatedPrepaid = yearIncomeTax({
    totalPay: input.totalPay,
    dependents: input.dependents,
    children: input.children,
    pensionPaid: input.pensionPaid,
    insurancePaid: input.insurancePaid,
  }).determined;
  const prepaidKnown = typeof input.prepaid === "number" && input.prepaid >= 0;
  const prepaid = prepaidKnown ? (input.prepaid as number) : estimatedPrepaid;
  const refundIncome = prepaid - tax.determined;
  // 지방소득세도 같은 비율로 돌려받거나 더 낸다
  const refundLocal = Math.floor(prepaid * 0.1) - tax.localTax;
  return {
    ...tax,
    prepaid,
    prepaidEstimated: !prepaidKnown,
    /** 양수면 환급, 음수면 추가 납부 (지방소득세 포함) */
    refund: refundIncome + refundLocal,
    refundIncome,
    refundLocal,
  };
}

/** 4대 보험 본인 부담(연)을 총급여로 어림한다 — 연말정산 입력칸이 비었을 때 */
export function estimateYearInsurance(totalPay: number, rules: InsuranceRules) {
  const monthly = Math.max(0, totalPay) / 12;
  const healthTotal = floor10(monthly * rules.health);
  const health = floor10(healthTotal / 2);
  const longTerm = floor10(floor10(healthTotal * rules.longTermOfHealth) / 2);
  const employ = floor10(monthly * rules.employWorker);
  const pensionBase = Math.min(rules.pensionCap, Math.max(rules.pensionFloor, monthly));
  const pension = monthly > 0 ? floor10((pensionBase * rules.pension) / 2) : 0;
  return { pension: pension * 12, insurance: (health + longTerm + employ) * 12 };
}

// ── 주휴수당·알바 월급 ────────────────────────────────────────

/** 한 달 평균 주 수 = 365 ÷ 7 ÷ 12 */
export const WEEKS_PER_MONTH = 365 / 7 / 12;

export type PartTimeDeduction = "none" | "insurance" | "freelance";

export interface PartTimeInput {
  /** 시급 */
  hourly: number;
  /** 1주 소정근로시간 */
  weeklyHours: number;
  /** 공제 방식 — 없음 / 4대 보험 근로자 부담 / 3.3%(사업소득) */
  deduction?: PartTimeDeduction;
}

/**
 * 주휴수당 — 1주 소정근로시간 15시간 이상이면 (주 시간 ÷ 40) × 8시간분 (40시간 이상은 8시간).
 * 월급 = (주 근로시간 + 주휴시간) × 4.345주 × 시급. 월 시간은 고용노동부 고시처럼 반올림한다(주 40시간 → 209시간).
 */
export function calcPartTime(
  { hourly, weeklyHours, deduction = "none" }: PartTimeInput,
  minWage: number,
  rules?: InsuranceRules
) {
  const w = Math.max(0, weeklyHours);
  const workHours = Math.min(w, 40); // 40시간 넘는 연장근로는 따로(5인 이상 1.5배)
  const holidayHours = w >= 15 ? (workHours / 40) * 8 : 0;
  const weeklyHoliday = Math.round(holidayHours * hourly);
  const weeklyPay = Math.round(workHours * hourly) + weeklyHoliday;
  const monthlyHours = Math.round((workHours + holidayHours) * WEEKS_PER_MONTH);
  const monthlyGross = Math.round(monthlyHours * hourly);

  let deducted = 0;
  if (deduction === "freelance") {
    deducted = floor10(monthlyGross * 0.03) + floor10(floor10(monthlyGross * 0.03) * 0.1);
  } else if (deduction === "insurance" && rules) {
    const healthTotal = floor10(monthlyGross * rules.health);
    const health = floor10(healthTotal / 2);
    const longTerm = floor10(floor10(healthTotal * rules.longTermOfHealth) / 2);
    const employ = floor10(monthlyGross * rules.employWorker);
    const pensionBase = Math.min(rules.pensionCap, Math.max(rules.pensionFloor, monthlyGross));
    const pension = floor10((pensionBase * rules.pension) / 2);
    deducted = health + longTerm + employ + pension;
  }

  return {
    workHours,
    holidayHours,
    weeklyHoliday,
    weeklyPay,
    monthlyHours,
    monthlyGross,
    deducted,
    monthlyNet: monthlyGross - deducted,
    eligibleHoliday: w >= 15,
    belowMinWage: hourly < minWage,
    overtime: Math.max(0, w - 40),
    /** 주 15시간 미만이면 국민연금·건강보험 의무가입이 아닐 수 있다(월 60시간 미만) */
    shortHours: w < 15,
  };
}
