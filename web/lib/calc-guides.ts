/**
 * 계산기 해설 — 계산식, 사례 3개, 연도별 변경점, 자주 묻는 질문, 이어서 볼 곳.
 *
 * 사례 금액은 lib/calc-rules.ts 의 같은 함수로 계산한다 → 법정 수치를 고치면 해설도 함께 맞춰진다.
 * 사실은 공식 고시·법령 기준으로 쓰고, 개인별로 달라지는 부분은 "달라질 수 있어요"로 남긴다.
 */
import {
  BASIC_PENSION,
  BENEFIT_DAYS,
  EARNED_INCOME,
  GROWTH_CHECKED_AT,
  INSURANCE,
  INSURANCE_PREV,
  JEONSE,
  LEAVE_BOTH,
  LEAVE_STANDARD,
  RULES_YEAR,
  UNEMPLOYMENT,
  UNEMPLOYMENT_PREV,
  calcBasicPension,
  calcEarnedIncome,
  calcInsurance,
  calcJeonse,
  calcParentalLeave,
  calcSeverancePay,
  calcSeveranceTax,
  calcUnemployment,
  unemploymentLower,
} from "./calc-rules";
import { BASE_MONTHLY_INCOME, BENEFIT_THRESHOLDS, YEAR as MEDIAN_YEAR } from "./eligibility";
import { MEDIAN_INCOME_PREV } from "./median-income";
import { calcPartTime, calcSalary, calcYearEnd, estimateYearInsurance } from "./calc-pay";

const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
const man = (n: number) => `${(Math.round(n / 1000) / 10).toLocaleString("ko-KR")}만 원`;
/** 1억 이상은 억+만 단위로 — 재산·대출 한도를 읽기 쉽게 */
const eok = (n: number) => {
  if (n < 100_000_000) return won(n);
  const e = Math.floor(n / 100_000_000);
  const m = Math.round((n % 100_000_000) / 10_000);
  return m ? `${e}억 ${m.toLocaleString("ko-KR")}만 원` : `${e}억 원`;
};

export interface CalcExample {
  title: string;
  lines: string[];
  result: string;
}

export interface CalcGuide {
  slug: string;
  /** 계산기 이름 (h1 과 같게) */
  name: string;
  /** 검색 결과·OG 설명 (완결 문장, 150자 안쪽) */
  description: string;
  keywords: string[];
  /** 해설 첫 단락 — 이 계산기가 무엇을 계산하는지 */
  lead: string;
  formula: { title: string; steps: string[] };
  examples: CalcExample[];
  changes: { title: string; rows: { item: string; prev: string; now: string }[]; note?: string };
  faq: { q: string; a: string }[];
  /** 관련 지원사업을 가져올 분야(DB category) */
  relatedCategories: string[];
  /**
   * 계산기와 직접 이어지는 제도 이름 — 분야(category)보다 먼저 찾는다.
   * 실업급여 → 국민취업지원제도·조기재취업수당·내일배움카드처럼, 같은 분야가 없어도 이름으로 이어지는 사업이 있다.
   * (lib/calc-next-steps.ts 가 이름·요약에서 이 낱말을 찾아 '지금 접수 중'인 것만 보여 준다)
   */
  relatedKeywords?: string[];
  links: { href: string; label: string }[];
  official: { href: string; label: string };
  /** 표가 필요한 계산기 (복지 자격 진단의 가구원 수별 중위소득표) */
  table?: { caption: string; head: string[]; rows: string[][]; note?: string };
  /** 법정 기준 최종 확인일 — 없으면 RULES_CHECKED_AT */
  checkedAt?: string;
}

// ── 실업급여 ───────────────────────────────────────────────
const u1 = calcUnemployment({ monthlyWage: 2_500_000, insuredYears: 2, over50: false });
const u2 = calcUnemployment({ monthlyWage: 4_000_000, insuredYears: 6, over50: false });
const u3 = calcUnemployment({ monthlyWage: 3_000_000, insuredYears: 12, over50: true });
const uLower = unemploymentLower(8);
const uLowerPrev = unemploymentLower(8, UNEMPLOYMENT_PREV.minWageHourly);

/** 사례 한 줄 — 상한·하한 중 무엇이 걸렸는지 (2027년처럼 하한이 상한보다 크면 고임금자도 하한액) */
function unemploymentLine(r: ReturnType<typeof calcUnemployment>): string {
  const base = `평균임금 × 60% = 하루 ${won(r.rawDaily)}`;
  if (r.lowerOverUpper && r.rawDaily > r.lower) return `${base} → 상한(${won(UNEMPLOYMENT.dailyUpper)})보다 하한이 더 커서 하한 ${won(r.dailyBenefit)}을 받아요.`;
  if (r.isLower) return `${base} → 하한보다 적어서 하한 ${won(r.dailyBenefit)}을 받아요.`;
  if (r.isUpper) return `${base} → 상한을 넘어서 ${won(r.dailyBenefit)}을 받아요.`;
  return `${base}을 그대로 받아요.`;
}

const unemployment: CalcGuide = {
  slug: "unemployment",
  name: "실업급여 계산기",
  description: `월급·고용보험 가입 기간·나이를 넣으면 ${RULES_YEAR}년 기준 실업급여(구직급여) 하루 금액, 받는 기간, 총액을 계산해요. ${RULES_YEAR}년 최저임금 ${won(UNEMPLOYMENT.minWageHourly)}으로 하루 하한 ${won(uLower)}(8시간)을 반영했어요.`,
  keywords: [`${RULES_YEAR} 실업급여 계산기`, `실업급여 계산기 ${RULES_YEAR}`, "구직급여 계산", "실업급여 조건", "실업급여 수급기간", "실업급여 상한액", "실업급여 하한액"],
  lead: `실업급여(정식 이름은 구직급여)는 회사를 그만둔 뒤 다시 일자리를 찾는 동안 고용보험에서 받는 돈이에요. 금액은 퇴직 전 평균임금의 60%인데, 상한액(${won(UNEMPLOYMENT.dailyUpper)})을 넘으면 상한까지만 주고, 하한액(하루 8시간 근무면 ${won(uLower)})보다 적으면 하한액을 줘요. ${RULES_YEAR}년에는 최저임금이 ${won(UNEMPLOYMENT.minWageHourly)}으로 올라 하한액이 상한액보다 커졌기 때문에, 하루 8시간 일하던 사람은 월급과 상관없이 하루 ${won(uLower)}을 받아요. 받는 기간은 고용보험에 가입한 기간과 나이에 따라 120일에서 270일까지 달라요.`,
  formula: {
    title: "어떻게 계산하나요",
    steps: [
      "① 평균임금(하루) = 퇴직 전 3개월 동안 받은 임금 총액 ÷ 그 3개월의 날짜 수(약 91일). 기본급과 매달 받는 수당이 들어가요.",
      `② 구직급여 하루 금액 = 평균임금 × 60%를 상한(${won(UNEMPLOYMENT.dailyUpper)})까지로 자른 뒤, 하한(최저시급 ${won(UNEMPLOYMENT.minWageHourly)} × 80% × 하루 소정근로시간)보다 적으면 하한을 줘요(고용보험법 제46조). 하루 8시간 근무면 하한은 ${won(uLower)}이에요.`,
      `③ 받는 기간 = 고용보험 가입 기간 × 이직 당시 나이로 정해진 일수. 50세 미만은 ${BENEFIT_DAYS.map((b) => b[1]).join("·")}일, 50세 이상과 장애인은 ${BENEFIT_DAYS.map((b) => b[2]).join("·")}일이에요.`,
      "④ 총액 = 하루 금액 × 받는 기간. 실제로는 4주(28일)마다 실업 인정을 받고 그만큼씩 나눠서 들어와요.",
    ],
  },
  examples: [
    {
      title: "월급 250만 원, 2년 근무, 40세",
      lines: [unemploymentLine(u1), `가입 기간 1~3년, 50세 미만 → ${u1.days}일`],
      result: `총 ${won(u1.total)} (한 달 약 ${man(u1.monthly)})`,
    },
    {
      title: "월급 400만 원, 6년 근무, 45세",
      lines: [unemploymentLine(u2), `가입 기간 5~10년, 50세 미만 → ${u2.days}일`],
      result: `총 ${won(u2.total)} (한 달 약 ${man(u2.monthly)})`,
    },
    {
      title: "월급 300만 원, 12년 근무, 52세",
      lines: [unemploymentLine(u3), `가입 기간 10년 이상, 50세 이상 → ${u3.days}일`],
      result: `총 ${won(u3.total)} (한 달 약 ${man(u3.monthly)})`,
    },
  ],
  changes: {
    title: `${UNEMPLOYMENT_PREV.year} → ${RULES_YEAR} 달라진 점`,
    rows: [
      { item: "최저시급", prev: won(UNEMPLOYMENT_PREV.minWageHourly), now: won(UNEMPLOYMENT.minWageHourly) },
      { item: "하루 하한액(8시간)", prev: won(uLowerPrev), now: won(uLower) },
      { item: "하루 상한액", prev: won(UNEMPLOYMENT_PREV.dailyUpper), now: UNEMPLOYMENT.dailyUpper === UNEMPLOYMENT_PREV.dailyUpper ? `${won(UNEMPLOYMENT.dailyUpper)} (아직 그대로)` : won(UNEMPLOYMENT.dailyUpper) },
    ],
    note: `최저임금 인상으로 하한액(${won(uLower)})이 상한액(${won(UNEMPLOYMENT.dailyUpper)})보다 커졌어요. 이럴 때는 법에 따라 하한액을 주므로, 하루 8시간 일하던 사람은 모두 하루 ${won(uLower)}이에요. ${RULES_YEAR}년 상한액을 바꾸는 시행령과 '주 6일 지급'·고용보험료 인상 개편안(2026년 9월 정부안)은 아직 확정되지 않아 넣지 않았어요. 확정되면 금액과 지급 방식이 바뀔 수 있어요. ${RULES_YEAR}년 1월 1일 이후 그만둔 사람부터 적용되고, 신청한 날이 아니라 그만둔 날이 기준이에요.`,
  },
  faq: [
    { q: "실업급여를 받으려면 얼마나 일해야 하나요?", a: "그만두기 전 18개월 동안 고용보험에 가입해 일한 날(유급 휴일 포함, 피보험단위기간)이 180일 이상이어야 해요. 달력으로 6개월이 아니라 실제 근무일 기준이라, 주 5일 근무라면 7개월 남짓 걸려요." },
    { q: "스스로 그만두면 못 받나요?", a: "원칙적으로 자발적 퇴사는 받을 수 없어요. 다만 임금을 2개월 넘게 못 받았거나, 회사가 멀리 옮겨 통근이 어려워졌거나, 질병·괴롭힘처럼 계속 일하기 어려운 정당한 사유가 확인되면 받을 수 있어요. 최종 판단은 고용센터가 해요." },
    { q: "계약 기간이 끝나서 그만둔 것도 되나요?", a: "네. 계약 만료로 더 일할 수 없게 된 경우는 비자발적 이직으로 보아 받을 수 있어요. 회사가 연장을 제안했는데 본인이 거절했다면 사정에 따라 달라져요." },
    { q: "신청은 언제, 어디서 하나요?", a: "그만둔 다음 날부터 신청할 수 있어요. 고용24(work24.go.kr)에서 구직 등록과 수급자격 신청자 온라인 교육을 마친 뒤, 사는 곳 고용센터에 수급자격을 신청해요. 받는 기간은 그만둔 다음 날부터 12개월 안이라, 늦게 신청하면 남은 날을 다 못 받을 수 있어요." },
    { q: "실업급여에 세금이 붙나요?", a: "구직급여는 비과세라 소득세를 떼지 않아요. 건강보험은 직장가입자에서 지역가입자로 바뀌는데, 퇴직 전 18개월 중 1년 넘게 직장가입자였다면 임의계속가입을 신청해 퇴직 전 수준의 보험료를 낼 수 있어요." },
    { q: "받는 동안 아르바이트를 해도 되나요?", a: "할 수 있지만 일한 날과 번 돈을 실업 인정 때 반드시 신고해야 해요. 신고한 만큼 그 기간 급여가 줄거나 빠져요. 신고하지 않으면 부정수급으로 받은 돈을 돌려주고 추가로 징수될 수 있어요." },
    { q: "빨리 재취업하면 손해인가요?", a: "아니에요. 받을 날이 절반 이상 남은 상태에서 재취업해 12개월 넘게 일하면, 남은 구직급여의 절반을 조기재취업수당으로 받을 수 있어요." },
    { q: "65세가 넘어도 받을 수 있나요?", a: "65세 전부터 같은 곳에서 계속 일하다 그만뒀다면 받을 수 있어요. 65세 이후 새로 고용된 경우는 실업급여(구직급여) 적용 대상이 아니에요." },
    { q: "계산기 결과와 실제 금액이 다를 수 있나요?", a: "네. 이 계산기는 월급을 3개월 같은 금액으로 보고 약 91일로 나눠 계산해요. 실제로는 퇴직 전 3개월의 정확한 임금과 날짜 수, 상여금·연차수당 포함 여부로 하루 금액이 조금 달라질 수 있어요." },
  ],
  // 실업급여와 맞는 분류(취업·일자리)가 아직 없다 — 억지로 청년·생활복지를 붙이지 않고, 이름으로 이어지는 제도를 먼저 찾는다
  relatedCategories: [],
  relatedKeywords: ["국민취업지원제도", "조기재취업수당", "내일배움카드", "구직활동지원", "취업지원"],
  links: [
    { href: "/calculator/severance", label: "퇴직금 계산기" },
    { href: "/calculator/health-insurance", label: "4대 보험료 계산기" },
    { href: "/category/youth", label: "청년 취업·생활 지원" },
    { href: "/category/welfare", label: "생활·복지 지원" },
  ],
  official: { href: "https://www.work24.go.kr", label: "고용24에서 실업급여 신청·모의계산" },
};

// ── 육아휴직 급여 ──────────────────────────────────────────
const p1 = calcParentalLeave(3_000_000, 12);
const p2 = calcParentalLeave(2_000_000, 12);
const p3 = calcParentalLeave(5_000_000, 6, true);
const [s1, s2, s3] = LEAVE_STANDARD;

const parentalLeave: CalcGuide = {
  slug: "parental-leave",
  name: "육아휴직 급여 계산기",
  description: `통상임금과 휴직 기간을 넣으면 ${RULES_YEAR}년 기준 육아휴직 급여를 달마다 계산해요. 첫 3개월 상한 ${man(s1.upper)}, 6+6 부모육아휴직제 최대 ${man(LEAVE_BOTH[5].upper)}까지 반영했어요.`,
  keywords: [`${RULES_YEAR} 육아휴직 급여 계산기`, `육아휴직 급여 계산기 ${RULES_YEAR}`, "육아휴직 급여 상한", "6+6 부모육아휴직제", "육아휴직 급여 신청", "육아휴직 사후지급금"],
  lead: `육아휴직 급여는 아이를 돌보려고 휴직한 동안 고용보험에서 받는 돈이에요. 휴직 초반일수록 많이 받도록 짜여 있어서 첫 3개월은 통상임금의 100%(월 최대 ${man(s1.upper)}), 4~6개월은 100%(최대 ${man(s2.upper)}), 7개월째부터는 80%(최대 ${man(s3.upper)})를 받아요. 아무리 적어도 월 ${man(s1.lower)}은 받아요. 생후 18개월 안의 아이를 둔 부모가 둘 다 휴직하면 6+6 부모육아휴직제로 첫 6개월 상한이 더 올라가요.`,
  formula: {
    title: "어떻게 계산하나요",
    steps: [
      "① 통상임금 확인 — 기본급과 매달 고정으로 받는 수당을 더한 월급이에요. 성과급처럼 정해지지 않은 돈은 빠져요.",
      `② 달마다 지급률 적용 — 1~3개월 100%, 4~6개월 100%, 7개월째부터 80%.`,
      `③ 상·하한 맞추기 — 1~3개월 최대 ${man(s1.upper)}, 4~6개월 최대 ${man(s2.upper)}, 7개월~ 최대 ${man(s3.upper)}, 모든 달 최소 ${man(s1.lower)}.`,
      `④ 6+6 부모육아휴직제 — 부모 모두 휴직하면 각자 1개월째 ${man(LEAVE_BOTH[0].upper)}부터 한 달에 50만 원씩 올라 6개월째 ${man(LEAVE_BOTH[5].upper)}까지(통상임금 100%). 7개월째부터는 일반 기준을 따라요.`,
    ],
  },
  examples: [
    {
      title: "통상임금 300만 원, 12개월 휴직",
      lines: [`1~3개월: 월 ${man(p1.rows[0].benefit)} × 3`, `4~6개월: 월 ${man(p1.rows[3].benefit)} × 3 (상한)`, `7~12개월: 300만 원 × 80% = 240만 원 → 상한 ${man(p1.rows[6].benefit)} × 6`],
      result: `총 ${won(p1.total)} (월 평균 약 ${man(p1.average)})`,
    },
    {
      title: "통상임금 200만 원, 12개월 휴직",
      lines: [`1~6개월: 월 ${man(p2.rows[0].benefit)} × 6 (상한보다 적어서 그대로)`, `7~12개월: 200만 원 × 80% = 월 ${man(p2.rows[6].benefit)} × 6`],
      result: `총 ${won(p2.total)} (월 평균 약 ${man(p2.average)})`,
    },
    {
      title: "6+6 부모육아휴직제, 부모 모두 통상임금 500만 원, 각자 6개월",
      lines: [`엄마·아빠 각자 ${p3.rows.map((r) => (r.benefit / 10000).toLocaleString("ko-KR")).join("·")}만 원`, "두 사람이 같은 기간 또는 다른 기간에 써도 각자 첫 6개월에 적용돼요."],
      result: `한 사람 ${won(p3.total)}, 부부 합계 ${won(p3.total * 2)}`,
    },
  ],
  changes: {
    title: `최근 달라진 점 (2025년 시행, ${RULES_YEAR}년 유지)`,
    rows: [
      { item: "1~3개월 상한", prev: "150만 원 (80%)", now: `${man(s1.upper)} (100%)` },
      { item: "4~6개월 상한", prev: "150만 원 (80%)", now: `${man(s2.upper)} (100%)` },
      { item: "7개월~ 상한", prev: "150만 원 (80%)", now: `${man(s3.upper)} (80%)` },
      { item: "사후지급금", prev: "25%는 복직 6개월 뒤", now: "휴직 중 매달 전액" },
      { item: "최대 기간", prev: "1년", now: "1년 (부모 각 3개월 이상 사용 시 1년 6개월)" },
    ],
    note: `${RULES_YEAR}년에도 금액 기준이 2025년과 같아요(${RULES_YEAR}년에 상·하한을 바꾼 고시는 아직 없어요). 사후지급금 폐지는 2025년 1월 1일 이후 휴직을 시작한 사람부터 적용돼요.`,
  },
  faq: [
    { q: "누가 받을 수 있나요?", a: "만 8세 이하 또는 초등학교 2학년 이하 자녀를 키우는 근로자가 30일 이상 육아휴직을 하고, 휴직 시작 전 고용보험 피보험단위기간이 180일 이상이면 받을 수 있어요. 엄마·아빠 각자 받을 수 있어요." },
    { q: "신청은 언제 하나요?", a: "휴직을 시작하고 1개월이 지난 뒤부터, 휴직이 끝난 날 이후 12개월 안에 신청해야 해요. 고용24에서 매달 신청하거나 몇 달 치를 모아 신청할 수 있고, 12개월이 지나면 받지 못해요." },
    { q: "통상임금은 어떻게 알 수 있나요?", a: "기본급과 직책수당·자격수당처럼 매달 정해진 금액으로 받는 수당을 더한 금액이에요. 회사가 고용센터에 내는 '육아휴직 확인서'에 적히니, 인사 담당자에게 물어보면 정확해요." },
    { q: "6+6 부모육아휴직제는 동시에 써야 하나요?", a: "아니에요. 자녀가 생후 18개월이 되기 전에 부모가 각각 육아휴직을 쓰면 되고, 같은 기간에 쓰든 순서대로 쓰든 상관없어요. 두 번째로 휴직한 사람이 6+6 기준으로 받기 시작하면 먼저 휴직한 사람의 첫 6개월도 차액을 더 받아요." },
    { q: "육아휴직을 나눠서 쓸 수 있나요?", a: "네. 2025년 2월 23일부터는 3번까지 나눠서 쓸 수 있어요(이전에는 2번). 나눠 쓰더라도 달수는 처음 휴직한 날부터 이어서 세요." },
    { q: "1년 6개월은 누구나 쓸 수 있나요?", a: "부모가 같은 자녀로 각각 3개월 이상 육아휴직을 쓰면 각자 6개월씩 늘어나 1년 6개월이 돼요. 한부모와 중증 장애아동의 부모도 1년 6개월까지 쓸 수 있어요." },
    { q: "육아휴직 급여에 세금이 붙나요?", a: "육아휴직 급여는 비과세라 소득세를 떼지 않아요. 다만 회사가 따로 주는 돈이 있으면 그 금액에 따라 급여가 줄 수 있어요." },
    { q: "휴직 중에 아르바이트를 해도 되나요?", a: "육아휴직 중 다른 곳에 취업하거나 사업을 하면 그 기간 급여를 받을 수 없어요. 미리 고용센터에 신고하지 않고 받으면 부정수급이 돼요." },
    { q: "계산기 결과와 실제 금액이 다를 수 있나요?", a: "휴직을 달 중간에 시작하거나 끝내면 그달은 일할 계산해요. 회사에서 휴직 중 따로 받는 돈이 있거나 통상임금 산정이 다르면 실제 금액이 달라질 수 있어요." },
  ],
  relatedCategories: ["육아", "출산"],
  relatedKeywords: ["부모급여", "육아휴직", "아동수당", "첫만남이용권", "아이돌봄"],
  links: [
    { href: "/category/childcare", label: "육아 지원사업" },
    { href: "/category/birth", label: "출산 지원사업" },
    { href: "/calculator/welfare", label: "복지 자격 진단" },
    { href: "/calculator/health-insurance", label: "4대 보험료 계산기" },
  ],
  official: { href: "https://www.work24.go.kr", label: "고용24에서 육아휴직 급여 신청" },
};

// ── 4대 보험료 ─────────────────────────────────────────────
const h1 = calcInsurance(2_500_000);
const h2 = calcInsurance(4_000_000);
const h3 = calcInsurance(7_000_000);
const pct = (r: number, d = 2) => `${(r * 100).toFixed(d)}%`;

const healthInsurance: CalcGuide = {
  slug: "health-insurance",
  name: "건강보험료 계산기",
  description: `월급(보수월액)을 넣으면 ${RULES_YEAR}년 요율로 건강보험·장기요양·고용보험·국민연금 본인 부담액과 실수령 월급을 계산해요. 건강보험 ${pct(INSURANCE.health)}, 국민연금 ${pct(INSURANCE.pension, 1)}를 반영했어요.`,
  keywords: [`${RULES_YEAR} 건강보험료 계산기`, `건강보험료 계산기 ${RULES_YEAR}`, `${RULES_YEAR} 건강보험료율`, "장기요양보험료율", "4대보험 계산기", "국민연금 보험료율", "월급 실수령액"],
  lead: `직장인 월급에서는 건강보험료, 장기요양보험료, 고용보험료, 국민연금 네 가지가 빠져요. 모두 월급(정확히는 비과세 수당을 뺀 보수월액)에 요율을 곱해 정하고, 회사와 절반씩 나눠 내요. ${RULES_YEAR}년에는 건강보험료율이 ${pct(INSURANCE.health)}로 그대로지만, 장기요양보험료가 건강보험료의 ${pct(INSURANCE.longTermOfHealth)}로, 국민연금 보험료율이 ${pct(INSURANCE.pension, 1)}로 올라서 같은 월급이라도 작년보다 조금 더 빠져요.`,
  formula: {
    title: "어떻게 계산하나요",
    steps: [
      `① 건강보험료 = 보수월액 × ${pct(INSURANCE.health)} → 본인 절반(${pct(INSURANCE.health / 2, 3)})`,
      `② 장기요양보험료 = 건강보험료 × ${pct(INSURANCE.longTermOfHealth)} → 본인 절반`,
      `③ 고용보험료 = 보수월액 × ${pct(INSURANCE.employWorker, 1)} (본인 부담분)`,
      `④ 국민연금 = 기준소득월액 × ${pct(INSURANCE.pension, 1)} → 본인 절반(${pct(INSURANCE.pension / 2)}). 기준소득월액은 ${man(INSURANCE.pensionFloor)}~${man(INSURANCE.pensionCap)} 사이로 맞춰요.`,
      "⑤ 보험료는 10원 미만을 버려요. 식대(월 20만 원까지) 같은 비과세 수당은 보수월액에서 빠져요.",
    ],
  },
  examples: [
    { title: "월급 250만 원", lines: [`건강 ${won(h1.healthWorker)} · 장기요양 ${won(h1.ltWorker)} · 고용 ${won(h1.employWorker)} · 국민연금 ${won(h1.pensionWorker)}`], result: `본인 부담 합계 ${won(h1.totalWorker)}` },
    { title: "월급 400만 원", lines: [`건강 ${won(h2.healthWorker)} · 장기요양 ${won(h2.ltWorker)} · 고용 ${won(h2.employWorker)} · 국민연금 ${won(h2.pensionWorker)}`], result: `본인 부담 합계 ${won(h2.totalWorker)}` },
    {
      title: "월급 700만 원 (국민연금 상한 적용)",
      lines: [`국민연금은 ${man(INSURANCE.pensionCap)}까지만 계산 → ${won(h3.pensionWorker)}`, `건강 ${won(h3.healthWorker)} · 장기요양 ${won(h3.ltWorker)} · 고용 ${won(h3.employWorker)}`],
      result: `본인 부담 합계 ${won(h3.totalWorker)}`,
    },
  ],
  changes: {
    title: `${INSURANCE_PREV.year} → ${RULES_YEAR} 달라진 점`,
    rows: [
      { item: "건강보험료율", prev: pct(INSURANCE_PREV.health), now: pct(INSURANCE.health) },
      { item: "장기요양(건보료 대비)", prev: pct(INSURANCE_PREV.longTermOfHealth), now: pct(INSURANCE.longTermOfHealth) },
      { item: "국민연금 보험료율", prev: pct(INSURANCE_PREV.pension, 1), now: pct(INSURANCE.pension, 1) },
      { item: "고용보험 근로자 부담", prev: pct(INSURANCE.employWorker, 1), now: `${pct(INSURANCE.employWorker, 1)} (인상안 확정 전)` },
      { item: "국민연금 기준소득월액 상한", prev: man(INSURANCE_PREV.pensionCap), now: `${man(INSURANCE.pensionCap)} (${RULES_YEAR}년 6월까지)` },
    ],
    note: `장기요양보험료율은 소득 대비 0.9994%예요. 국민연금 보험료율은 2026년부터 2033년까지 매년 0.5%p씩 올라 13%가 돼요. 고용보험료율을 1.8%에서 2.0%(근로자 0.9% → 1.0%)로 올리는 정부안(2026년 9월)은 아직 확정되지 않아 0.9%로 계산해요. 국민연금 기준소득월액 상·하한은 ${RULES_YEAR}년 7월에 다시 정해져요.`,
  },
  faq: [
    { q: "보수월액은 월급과 같은가요?", a: "거의 같지만 식대(월 20만 원까지)나 자가운전보조금 같은 비과세 수당은 빠져요. 급여명세서의 '과세 급여'에 가까운 금액을 넣으면 실제와 비슷해요." },
    { q: "매년 4월에 건강보험료가 더 나오는 이유는요?", a: "건강보험료는 작년 보수로 먼저 내고, 다음 해 4월에 실제 받은 보수로 다시 맞춰요. 작년에 월급이 올랐거나 성과급을 받았다면 4월에 차액을 더 내고, 줄었다면 돌려받아요." },
    { q: "국민연금은 왜 월급이 많아도 일정 금액에서 멈추나요?", a: `국민연금은 기준소득월액 상한(${man(INSURANCE.pensionCap)})까지만 보험료를 매겨요. 그보다 많이 벌어도 보험료는 같고, 나중에 받는 연금도 상한 기준으로 계산돼요.` },
    { q: "지역가입자도 이렇게 계산하나요?", a: "아니에요. 지역가입자 건강보험료는 소득과 재산을 점수로 바꿔 매기고, 회사 부담분이 없어 전액 본인이 내요. 이 계산기는 직장가입자 기준이에요." },
    { q: "고용보험료 회사 부담은 왜 더 많나요?", a: "실업급여 몫(0.9%)은 회사와 근로자가 똑같이 내고, 고용안정·직업능력개발 몫(0.25~0.85%)은 회사만 내요. 회사 규모에 따라 이 부분이 달라요." },
    { q: "실수령 월급은 이것만 빼면 되나요?", a: "여기에 근로소득세와 지방소득세가 더 빠져요. 소득세는 부양가족 수와 공제에 따라 달라 이 계산기에는 넣지 않았어요." },
  ],
  relatedCategories: [], // 건강보험료 — 맞는 분류 없음
  relatedKeywords: ["건강보험료", "두루누리", "지역가입자", "임의계속가입"],
  links: [
    { href: "/calculator/welfare", label: "복지 자격 진단 (건보료로 소득 추정)" },
    { href: "/calculator/unemployment", label: "실업급여 계산기" },
    { href: "/calculator/severance", label: "퇴직금 계산기" },
    { href: "/category/welfare", label: "생활·복지 지원" },
  ],
  official: { href: "https://www.nhis.or.kr", label: "국민건강보험공단 보험료 모의계산" },
};

// ── 퇴직금 ─────────────────────────────────────────────────
function severanceExample(monthly: number, bonus: number, years: number) {
  const days = Math.round(years * 365);
  const { severance } = calcSeverancePay(monthly, bonus, days);
  const { tax } = calcSeveranceTax(severance, years);
  return { severance, tax, net: severance - tax };
}
const v1 = severanceExample(3_000_000, 0, 3);
const v2 = severanceExample(4_000_000, 6_000_000, 7);
const v3 = severanceExample(5_000_000, 0, 15);

const severance: CalcGuide = {
  slug: "severance",
  name: "퇴직금 계산기",
  description: `입사일·퇴사일·월급을 넣으면 퇴직금과 퇴직소득세, 세후 실수령액을 계산해요. ${RULES_YEAR}년 퇴직소득세 기준을 반영했어요.`,
  keywords: [`${RULES_YEAR} 퇴직금 계산기`, `퇴직금 계산기 ${RULES_YEAR}`, "퇴직금 계산 방법", "퇴직소득세 계산", "평균임금 계산", "퇴직금 세금", "IRP 퇴직금"],
  lead: "퇴직금은 1년 이상, 주 15시간 이상 일한 근로자가 회사를 그만둘 때 받는 돈이에요. 근속 1년마다 30일분의 평균임금을 받는다고 생각하면 쉬워요. 받은 퇴직금에는 퇴직소득세가 붙는데, 오래 일할수록 공제가 커서 세율이 낮아져요. 이 계산기는 퇴직금과 세금(지방소득세 포함)을 함께 계산해 실제로 손에 쥐는 금액을 보여 줘요.",
  formula: {
    title: "어떻게 계산하나요",
    steps: [
      "① 평균임금(하루) = (퇴직 전 3개월 임금 + 1년 상여금 × 3/12 + 연차수당 × 3/12) ÷ 그 3개월 날짜 수(약 91일)",
      "② 퇴직금 = 평균임금 × 30일 × (재직일수 ÷ 365)",
      "③ 퇴직소득세: 퇴직금 − 근속연수공제(금액은 위 ‘근속연수공제’ 기준표) → 12배 하고 근속연수로 나눠 '환산급여' → 환산급여공제를 뺀 금액에 기본세율 → 다시 12로 나누고 근속연수를 곱해요(연분연승).",
      "④ 지방소득세로 퇴직소득세의 10%가 더 붙어요.",
    ],
  },
  examples: [
    { title: "월급 300만 원, 3년 근무", lines: [`퇴직금 ${won(v1.severance)}`, `퇴직소득세(지방세 포함) ${won(v1.tax)}`], result: `실수령 약 ${won(v1.net)}` },
    { title: "월급 400만 원 + 연 상여 600만 원, 7년 근무", lines: [`퇴직금 ${won(v2.severance)}`, `퇴직소득세(지방세 포함) ${won(v2.tax)}`], result: `실수령 약 ${won(v2.net)}` },
    { title: "월급 500만 원, 15년 근무", lines: [`퇴직금 ${won(v3.severance)}`, `퇴직소득세(지방세 포함) ${won(v3.tax)}`], result: `실수령 약 ${won(v3.net)}` },
  ],
  changes: {
    title: `${RULES_YEAR}년 퇴직금·퇴직소득세 기준`,
    rows: [
      { item: "퇴직금 계산식", prev: `${RULES_YEAR - 1}년`, now: "그대로" },
      { item: "퇴직소득세 공제·세율", prev: `${RULES_YEAR - 1}년`, now: "그대로" },
    ],
    note: "이 계산기는 2023년 이후 퇴직분 소득세법 기준(제48조·제55조)으로 계산해요. 2026년 세제개편은 퇴직금을 연금으로 받을 때의 감면만 넓혔고, 근속연수공제·환산급여공제·세율은 바꾸지 않았어요.",
  },
  faq: [
    { q: "퇴직금은 누가 받나요?", a: "같은 회사에서 1년 이상 일했고, 4주 평균 주 15시간 이상 일한 근로자라면 정규직·계약직·아르바이트 상관없이 받아요." },
    { q: "언제까지 받아야 하나요?", a: "회사는 퇴직 후 14일 안에 퇴직금을 줘야 해요. 서로 합의하면 늦출 수 있지만, 합의 없이 늦으면 지연 이자가 붙고 고용노동부에 진정할 수 있어요." },
    { q: "IRP 계좌로 받아야 한다는데요?", a: "55세 전에 퇴직하면 원칙적으로 퇴직금을 개인형 퇴직연금(IRP) 계좌로 받아요. IRP에서 바로 찾으면 퇴직소득세를 내고, 55세 이후 연금으로 나눠 받으면 퇴직소득세를 30%(연금 수령 10년 초과분은 40%) 덜 내요." },
    { q: "DB형·DC형 퇴직연금이면 이 계산이 맞나요?", a: "DB형(확정급여형)은 이 계산과 같은 방식으로 정해져요. DC형(확정기여형)은 회사가 매년 연봉의 1/12 이상을 넣고 운용한 결과가 퇴직금이라, 운용 수익에 따라 금액이 달라져요." },
    { q: "상여금과 연차수당도 들어가나요?", a: "네. 퇴직 전 1년 동안 받은 상여금과 연차수당의 3/12을 3개월 임금에 더해 평균임금을 계산해요. 이 계산기는 상여금 칸에 1년치를 넣으면 반영해요." },
    { q: "평균임금이 통상임금보다 적으면요?", a: "휴직이나 결근으로 퇴직 전 3개월 임금이 줄어 평균임금이 통상임금보다 적어지면, 통상임금을 평균임금으로 보고 계산해요." },
    { q: "계산기 결과와 실제 금액이 다를 수 있나요?", a: "이 계산기는 3개월을 91일로 보고 월급을 같은 금액으로 계산해요. 실제 날짜 수, 연차수당, 중간정산 여부, 비과세 퇴직소득에 따라 금액이 달라질 수 있어요. 정확한 세금은 홈택스 퇴직소득세 모의계산으로 확인해 주세요." },
  ],
  relatedCategories: [], // 퇴직금 — 맞는 분류 없음
  relatedKeywords: ["퇴직연금", "IRP", "노란우산", "퇴직"],
  links: [
    { href: "/calculator/unemployment", label: "실업급여 계산기" },
    { href: "/calculator/health-insurance", label: "4대 보험료 계산기" },
    { href: "/category/welfare", label: "생활·복지 지원" },
    { href: "/category/startup", label: "창업 지원사업" },
  ],
  official: { href: "https://www.moel.go.kr", label: "고용노동부 퇴직금 계산 안내" },
};

// ── 청약 가점 ──────────────────────────────────────────────
const apartment: CalcGuide = {
  slug: "apartment",
  name: "청약 가점 계산기",
  description: "무주택 기간·부양가족 수·청약통장 가입 기간을 넣으면 아파트 청약 가점(84점 만점)을 계산하고 항목별 점수를 보여 줘요. 민영주택 가점제 기준이에요.",
  keywords: [`${RULES_YEAR} 청약 가점 계산기`, `청약 가점 계산기 ${RULES_YEAR}`, "청약 가점 계산", "청약 가점표", "무주택 기간 점수", "부양가족 점수", "청약통장 가입기간 점수"],
  lead: "청약 가점은 민영아파트를 가점제로 분양할 때 당첨자를 정하는 점수예요. 무주택 기간(최대 32점), 부양가족 수(최대 35점), 청약통장 가입 기간(최대 17점)을 더해 84점 만점이에요. 인기 지역은 60점대 후반 이상이 필요할 때가 많아서, 내 점수를 알고 추첨제 물량이나 특별공급을 함께 노리는 게 좋아요.",
  formula: {
    title: "어떻게 계산하나요",
    steps: [
      "① 무주택 기간(32점): 1년 미만 2점, 이후 1년마다 2점씩 더해 15년 이상이면 32점. 만 30세가 된 날(그 전에 혼인했다면 혼인신고일)부터 세요.",
      "② 부양가족 수(35점): 0명 5점, 1명마다 5점씩 더해 6명 이상이면 35점. 배우자·자녀·같은 주민등록에 3년 이상 함께 산 부모님이 들어가요. 본인은 세지 않아요.",
      "③ 청약통장 가입 기간(17점): 6개월 미만 1점, 6개월~1년 미만 2점, 이후 1년마다 1점씩 더해 15년 이상이면 17점.",
      "④ 세 점수를 더한 값이 내 청약 가점이에요.",
    ],
  },
  examples: [
    { title: "무주택 5년, 부양가족 2명, 통장 7년", lines: ["무주택 5~6년 12점 + 부양가족 2명 15점 + 통장 7~8년 9점"], result: "36점" },
    { title: "무주택 10년, 부양가족 3명, 통장 12년", lines: ["무주택 10~11년 22점 + 부양가족 3명 20점 + 통장 12~13년 14점"], result: "56점" },
    { title: "무주택 15년 이상, 부양가족 4명, 통장 15년 이상", lines: ["무주택 32점 + 부양가족 4명 25점 + 통장 17점"], result: "74점" },
  ],
  changes: {
    title: "최근 달라진 점",
    rows: [
      { item: "배우자 통장 기간", prev: "합산 안 함", now: "배우자 가입 기간의 50% 합산 (최대 3점, 2024년 3월~)" },
      { item: "가점 항목·배점", prev: "84점 만점", now: "84점 만점 (무주택 32·부양가족 35·통장 17)" },
    ],
    note: "배우자 통장 합산은 이 계산기에 들어 있지 않아요. 배우자 통장이 있다면 가입 기간의 절반만큼(최대 3점) 통장 점수에 더해 보세요.",
  },
  faq: [
    { q: "무주택 기간은 언제부터 세나요?", a: "만 30세가 된 날부터 세요. 30세 전에 혼인했다면 혼인신고일부터예요. 그 사이 집을 가졌던 적이 있다면 마지막으로 집을 처분한 날부터 다시 세요." },
    { q: "부모님도 부양가족이 되나요?", a: "입주자모집공고일 기준으로 같은 주민등록등본에 3년 이상 함께 올라 있는 부모님(직계존속)이라면 들어가요. 부모님 중 한 분이라도 집이 있으면 두 분 모두 빠져요." },
    { q: "가점이 낮으면 당첨 기회가 없나요?", a: "아니에요. 전용 85㎡ 초과나 비규제 지역은 추첨제 물량이 있고, 신혼부부·생애최초·다자녀 같은 특별공급은 가점과 다른 기준으로 뽑아요." },
    { q: "점수를 잘못 넣고 당첨되면요?", a: "청약 때 입력한 가점이 서류 확인 결과와 다르면 당첨이 취소되고, 일정 기간 청약이 제한될 수 있어요. 등본과 통장 가입일을 꼭 확인하고 넣어 주세요." },
    { q: "공공분양에도 가점이 쓰이나요?", a: "공공분양 일반공급은 가점제가 아니라 납입 횟수·납입 인정 금액 같은 순차제 기준을 써요. 이 계산기는 민영주택 가점제 기준이에요." },
  ],
  relatedCategories: ["주거", "청년"],
  relatedKeywords: ["청약", "특별공급", "주택청약"],
  links: [
    { href: "/category/housing", label: "주거 지원사업" },
    { href: "/category/youth", label: "청년 지원사업" },
    { href: "/calculator/welfare", label: "복지 자격 진단" },
  ],
  official: { href: "https://www.applyhome.co.kr", label: "청약홈에서 가점 확인·청약 신청" },
};

// ── 복지 자격 진단 ─────────────────────────────────────────
const median = Object.entries(BASE_MONTHLY_INCOME).map(([n, v]) => [Number(n), v] as const);
// 급여 선정기준액 — 기준 중위소득 × 비율. 반올림은 lib/calc-lookup.ts 의 기준표와 같은 규칙을 쓴다
// (2026-12-02: 예전엔 여기만 버림(Math.floor)이라 같은 표가 화면에 두 번 나올 때 1원씩 달랐다)
const pctOf = (v: number, p: number) => won(Math.round((v * p) / 100));

const welfare: CalcGuide = {
  slug: "welfare",
  name: "복지 자격 진단",
  description: `가구원 수와 소득을 넣으면 ${MEDIAN_YEAR}년 기준 중위소득 대비 몇 %인지 알려 주고, 받을 수 있는 지원사업을 골라 줘요. 가구원 수별 중위소득표도 함께 볼 수 있어요.`,
  keywords: [`${MEDIAN_YEAR} 기준 중위소득`, `${MEDIAN_YEAR} 중위소득 계산기`, "중위소득 계산기", "기준 중위소득표", "복지 자격 확인", "생계급여 기준", "주거급여 기준"],
  lead: `정부 지원사업은 대부분 '기준 중위소득 ○% 이하'로 대상을 정해요. 기준 중위소득은 우리나라 가구를 소득순으로 줄 세웠을 때 딱 가운데 소득으로, 보건복지부가 해마다 가구원 수별로 정해요. ${MEDIAN_YEAR}년 4인 가구는 월 ${won(BASE_MONTHLY_INCOME[4])}이에요. 이 진단은 내 소득이 몇 %인지 계산하고, 그 비율로 받을 수 있는 지원을 골라 보여 줘요.`,
  formula: {
    title: "어떻게 계산하나요",
    steps: [
      "① 가구원 수 확인 — 주민등록상 같이 사는 가족 수예요. 제도마다 세는 방식이 조금씩 달라요.",
      "② 월 소득 입력 — 직접 넣거나, 원천징수영수증의 연 소득 또는 건강보험료(근로자 부담분)로 거꾸로 추정할 수 있어요.",
      "③ 비율 = 월 소득 ÷ 우리 가구원 수의 기준 중위소득 × 100",
      "④ 지원사업마다 정한 비율(예: 생계급여 32%, 주거급여 48%)과 비교해 해당 여부를 보여 줘요. 실제 심사는 소득에 재산을 소득으로 환산한 '소득인정액'으로 해요.",
    ],
  },
  examples: [
    { title: "1인 가구, 월 소득 180만 원", lines: [`180만 원 ÷ ${won(BASE_MONTHLY_INCOME[1])}`], result: `약 ${((1_800_000 / BASE_MONTHLY_INCOME[1]) * 100).toFixed(1)}% — 기초생활보장 기준(50% 이하)은 넘지만, 중위소득 100%·120% 이하 대상 지원은 해당될 수 있어요` },
    { title: "3인 가구, 월 소득 250만 원", lines: [`250만 원 ÷ ${won(BASE_MONTHLY_INCOME[3])}`], result: `약 ${((2_500_000 / BASE_MONTHLY_INCOME[3]) * 100).toFixed(1)}% — 주거급여(48%)·교육급여(50%) 기준 안쪽` },
    { title: "4인 가구, 월 소득 500만 원", lines: [`500만 원 ÷ ${won(BASE_MONTHLY_INCOME[4])}`], result: `약 ${((5_000_000 / BASE_MONTHLY_INCOME[4]) * 100).toFixed(1)}% — 중위소득 100% 이하 대상 지원을 찾아볼 수 있어요` },
  ],
  changes: {
    title: `${MEDIAN_YEAR - 1} → ${MEDIAN_YEAR} 달라진 점`,
    rows: [
      { item: "1인 가구 기준 중위소득", prev: won(MEDIAN_INCOME_PREV.single), now: won(BASE_MONTHLY_INCOME[1]) },
      { item: "4인 가구 기준 중위소득", prev: won(MEDIAN_INCOME_PREV.four), now: won(BASE_MONTHLY_INCOME[4]) },
      { item: "인상률(4인)", prev: "6.51%", now: `${(((BASE_MONTHLY_INCOME[4] / MEDIAN_INCOME_PREV.four) - 1) * 100).toFixed(2)}%` },
    ],
    note: "기준 중위소득이 오르면 같은 소득이라도 비율이 낮아져, 작년에 기준을 조금 넘었던 가구가 올해는 대상이 될 수 있어요.",
  },
  table: {
    caption: `${MEDIAN_YEAR}년 가구원 수별 기준 중위소득과 급여 선정 기준 (월, 원)`,
    head: ["가구원", "중위소득 100%", `생계 ${BENEFIT_THRESHOLDS.생계급여}%`, `의료 ${BENEFIT_THRESHOLDS.의료급여}%`, `주거 ${BENEFIT_THRESHOLDS.주거급여}%`, `교육 ${BENEFIT_THRESHOLDS.교육급여}%`],
    rows: median.map(([n, v]) => [
      `${n}인`,
      won(v),
      pctOf(v, BENEFIT_THRESHOLDS.생계급여),
      pctOf(v, BENEFIT_THRESHOLDS.의료급여),
      pctOf(v, BENEFIT_THRESHOLDS.주거급여),
      pctOf(v, BENEFIT_THRESHOLDS.교육급여),
    ]),
  },
  faq: [
    { q: "기준 중위소득은 누가 정하나요?", a: "보건복지부 중앙생활보장위원회가 매년 8월쯤 다음 해 기준을 정해 고시해요. 기초생활보장 급여를 비롯해 80여 개 복지 사업의 선정 기준으로 쓰여요." },
    { q: "소득은 세전인가요, 세후인가요?", a: "제도마다 달라요. 기초생활보장은 근로소득에서 일부를 공제한 '소득평가액'에 재산 환산액을 더한 소득인정액으로 판단해요. 이 진단은 입력한 월 소득을 그대로 비교하는 간이 판정이에요." },
    { q: "재산도 보나요?", a: "기초생활보장, 기초연금처럼 많은 제도가 집·차·예금 같은 재산을 소득으로 환산해 더해요. 그래서 소득만으로 기준 안쪽이어도 재산이 많으면 대상이 안 될 수 있어요." },
    { q: "8인 이상 가구는 어떻게 계산하나요?", a: "7인 가구 금액에 1명이 늘 때마다 정해진 금액을 더해요. 이 진단은 7인 이상을 7인 기준으로 보여 줘요." },
    { q: "결과가 '해당'이면 바로 받을 수 있나요?", a: "아니에요. 이 진단은 소득 비율로 가능성을 보여 주는 참고용이에요. 실제 지원은 각 사업의 공식 사이트나 주민센터에서 신청하고 심사를 받아야 정해져요." },
  ],
  relatedCategories: ["기타복지", "주거"],
  relatedKeywords: ["긴급복지", "생계급여", "차상위", "의료비"],
  links: [
    { href: "/me", label: "내 조건 저장하고 맞춤 지원 받기" },
    { href: "/category/welfare", label: "생활·복지 지원" },
    { href: "/category/housing", label: "주거 지원사업" },
    { href: "/calculator/health-insurance", label: "건강보험료 계산기" },
  ],
  official: { href: "https://www.bokjiro.go.kr", label: "복지로에서 모의계산·신청" },
};

// ── 근로장려금 ─────────────────────────────────────────────
const e1 = calcEarnedIncome({ household: "single", grossPay: 12_000_000 });
const e2 = calcEarnedIncome({ household: "singleEarner", grossPay: 20_000_000 });
const e3 = calcEarnedIncome({ household: "dual", grossPay: 30_000_000 });
const e4 = calcEarnedIncome({ household: "singleEarner", grossPay: 15_000_000, assets: 180_000_000 });

const earnedIncome: CalcGuide = {
  slug: "earned-income",
  name: "근로장려금 계산기",
  description: `가구유형과 부부합산 총급여액, 재산을 넣으면 2026년 귀속(2027년 5월 신청) 근로장려금 예상액을 계산해요. 단독 최대 ${man(EARNED_INCOME.maxAmount.single)}, 홑벌이 ${man(EARNED_INCOME.maxAmount.singleEarner)}, 맞벌이 ${man(EARNED_INCOME.maxAmount.dual)}과 재산 50% 감액을 반영했어요.`,
  keywords: ["근로장려금 계산기", "2027 근로장려금 계산기", "근로장려금 2027", "근로장려금 지급액", "근로장려금 재산 기준", "근로장려금 홑벌이 맞벌이", "근로장려금 신청 기간"],
  lead: `근로장려금은 일은 하고 있지만 소득이 적은 가구에 국세청이 해마다 주는 돈이에요. 받을 수 있는지는 부부합산 총소득과 가구원 재산으로 정하고, 얼마를 받는지는 총급여액 등으로 정해요. 금액은 소득이 늘수록 오르다가(점증) 최대액에서 머물고(평탄), 그 뒤로는 줄어들어요(점감). 그래서 월급이 아주 적어도, 많아도 최대액을 다 받지는 못해요. ${EARNED_INCOME.maxAmount.single / 10_000}만 원(단독)~${EARNED_INCOME.maxAmount.dual / 10_000}만 원(맞벌이)이 1년치 상한이고, 재산이 ${eok(EARNED_INCOME.assetCutStart)} 이상이면 산정액의 절반만 받아요.`,
  formula: {
    title: "어떻게 계산하나요",
    steps: [
      "① 가구유형을 고른다 — 배우자·부양자녀·70세 이상 직계존속이 모두 없으면 단독, 배우자 소득이 300만 원 미만이거나 부양가족이 있으면 홑벌이, 부부가 각각 300만 원 이상 벌면 맞벌이예요.",
      `② 총급여액 등으로 산정액을 구한다 — 근로소득 + 사업소득(총수입금액 × 업종별 조정률) + 종교인소득이에요. 단독은 400만 원까지 소득 × 165/400, 400~900만 원은 ${man(EARNED_INCOME.maxAmount.single)}, 900만 원을 넘으면 ${man(EARNED_INCOME.maxAmount.single)} − (소득 − 900만 원) × 165/1,300이에요.`,
      `③ 재산을 본다 — 가구원 전체 재산 합계(부채는 빼지 않아요)가 ${eok(EARNED_INCOME.assetCap)} 이상이면 받을 수 없고, ${eok(EARNED_INCOME.assetCutStart)} 이상이면 산정액의 50%만 받아요.`,
      "④ 신청 시기를 본다 — 정기 신청(5월 1일~6월 1일)을 놓치고 12월 1일까지 기한 후 신청하면 95%만 받아요. 결정액이 1만 5천 원보다 적으면 0원, 점증 구간에서 10만 원보다 적으면 10만 원, 점감 구간에서 3만 원보다 적으면 3만 원으로 맞춰져요.",
    ],
  },
  examples: [
    {
      title: "단독가구, 총급여 1,200만 원",
      lines: ["점감 구간(900만~2,200만 원) → 165만 원 − 300만 원 × 165/1,300", "재산 1억 7천만 원 미만이라 감액 없음"],
      result: `${won(e1.amount)} — 최대액의 ${Math.round(e1.ratio * 100)}%`,
    },
    {
      title: "홑벌이, 총급여 2,000만 원, 재산 1억 8천만 원",
      lines: ["산정액 285만 원 − 600만 원 × 285/1,800 = 190만 원", "재산이 1억 7천만 원 이상이라 산정액의 50%만"],
      result: `${won(e2.amount)} (재산 감액이 없으면 ${won(e2.raw)})`,
    },
    {
      title: "맞벌이, 부부합산 3,000만 원",
      lines: ["점감 구간(1,700만~4,400만 원) → 330만 원 − 1,300만 원 × 330/2,700"],
      result: `${won(e3.amount)} — 최대액의 ${Math.round(e3.ratio * 100)}%`,
    },
  ],
  changes: {
    title: "2025년 귀속 → 2026년 귀속(2027년 신청) 달라진 점",
    rows: [
      { item: "총소득 기준", prev: "단독 2,200만·홑벌이 3,200만·맞벌이 4,400만 원", now: "같음" },
      { item: "최대 지급액", prev: "단독 165만·홑벌이 285만·맞벌이 330만 원", now: "같음" },
      { item: "재산 기준", prev: "2억 4천만 원 미만", now: "같음 (1억 7천만 원 이상은 50% 감액)" },
    ],
    note: "2026년에 번 소득으로 2027년 5월에 신청하는 근로장려금은 2025년 귀속분과 기준이 같아요(맞벌이 총소득 기준은 2025년 귀속분부터 3,800만 원에서 4,400만 원으로 올랐어요). 최대 지급액을 360만 원까지 올리는 2026년 세제개편안은 2027년에 버는 소득(2028년 신청)부터이고, 국회 확정 전이에요.",
  },
  faq: [
    { q: "신청은 언제 하나요?", a: "2026년에 번 소득은 2027년 5월 1일부터 6월 1일까지 정기 신청해요. 놓쳤다면 6월 2일부터 12월 1일까지 기한 후 신청할 수 있지만, 이때는 산정액의 95%만 받아요. 근로소득만 있는 가구는 3월·9월에 반기 신청을 해서 35%를 먼저 받을 수도 있어요." },
    { q: "총소득과 총급여액 등은 무엇이 다른가요?", a: "총소득은 받을 자격이 있는지를 보는 기준으로 근로·사업·종교인 소득에 이자·배당·연금·기타소득까지 더해요. 총급여액 등은 얼마를 받는지를 정하는 기준으로 근로·사업·종교인 소득만 더해요. 그래서 예금 이자가 조금 있어도 자격 판단에만 쓰이고 금액 계산에는 들어가지 않아요." },
    { q: "재산에는 무엇이 들어가나요?", a: "주택·토지·건축물(시가표준액), 승용자동차, 전세금, 예금·주식 같은 금융자산, 회원권이 들어가요. 부채는 차감하지 않아요. 주택 전세금은 실제 전세금과 기준시가의 55%(간주전세금) 중 적은 금액으로 봐요." },
    { q: "맞벌이인데 배우자 소득이 적으면요?", a: "배우자의 총급여액 등이 300만 원 미만이면 맞벌이가 아니라 홑벌이 가구로 계산해요. 소득은 부부 합산으로 넣지만 최대액과 구간은 홑벌이 기준을 적용해요." },
    { q: "자녀장려금도 같이 받을 수 있나요?", a: "네, 별개 제도라 함께 신청할 수 있어요. 자녀장려금은 18세 미만 부양자녀가 있는 홑벌이·맞벌이 가구가 부부합산 소득 7,000만 원 미만이면 받고, 자녀 1명당 50만 원에서 100만 원까지예요. 근로장려금과 신청서가 하나로 묶여 있어요." },
    { q: "근로장려금에 세금이 붙나요?", a: "붙지 않아요. 근로장려금과 자녀장려금은 소득으로 보지 않아 비과세예요. 다만 다음 해 기초생활보장이나 기초연금 같은 복지 심사에서는 소득인정액에 영향을 줄 수 있어요." },
    { q: "계산 결과와 실제 지급액이 다를 수 있나요?", a: "네. 실제 결정액은 시행령 별표의 산정표(10만 원 단위)로 정해서 이 계산보다 조금 높게 나올 수 있고, 금융재산 조사 결과나 가구원 구성 확인에 따라 달라질 수 있어요. 이 계산은 신청 전에 규모를 가늠하는 참고용이에요." },
  ],
  relatedCategories: ["기타복지", "청년"],
  relatedKeywords: ["근로장려금", "자녀장려금", "소득지원"],
  links: [
    { href: "/calculator/welfare", label: "복지 자격 진단" },
    { href: "/calculator/health-insurance", label: "4대 보험료 계산기" },
    { href: "/guide/after-quitting", label: "퇴사·구직 직후 지원 패키지" },
    { href: "/guide/single-youth", label: "1인가구·청년 지원 패키지" },
  ],
  official: { href: "https://www.hometax.go.kr", label: "홈택스에서 근로장려금 신청·조회" },
  checkedAt: GROWTH_CHECKED_AT,
};

// ── 기초연금 ───────────────────────────────────────────────
const bp1 = calcBasicPension({ household: "single", generalAssets: 300_000_000 });
const bp2 = calcBasicPension({ household: "single", generalAssets: 800_000_000 });
const bp3 = calcBasicPension({ household: "couple", generalAssets: 600_000_000 });
const bp4 = calcBasicPension({ household: "single", workIncome: 1_500_000, generalAssets: 200_000_000 });

const basicPension: CalcGuide = {
  slug: "basic-pension",
  name: "기초연금 모의계산기",
  description: `만 65세 이상 단독·부부가구의 소득과 재산을 넣으면 월 기초연금 예상액을 계산해요. 2027년 금액은 1월 고시 전이라 2026년 고시 금액(단독 최대 ${won(BASIC_PENSION.baseAmount)}, 부부 ${won(BASIC_PENSION.baseAmount * BASIC_PENSION.coupleRate * 2)})으로 계산해요.`,
  keywords: ["기초연금 계산기", "2027 기초연금 계산기", "기초연금 2027", "기초연금 수령액", "기초연금 선정기준액", "기초연금 부부 감액", "기초연금 소득인정액"],
  lead: `기초연금은 만 65세 이상인데 소득과 재산이 적은 어르신께 매달 드리는 돈이에요. 받을 수 있는지는 소득인정액이 선정기준액(2026년 단독 월 ${man(BASIC_PENSION.selectSingle)}, 부부 월 ${man(BASIC_PENSION.selectCouple)}) 이하인지로 정해요. 소득인정액은 실제 소득에 집·전세보증금·예금 같은 재산을 월 소득으로 바꾼 금액을 더한 값이라, 재산이 있어도 한 번에 다 소득으로 잡히지는 않아요. 받는 금액은 기준연금액 ${won(BASIC_PENSION.baseAmount)}이 상한이고, 부부가 둘 다 받으면 각자 20%씩 줄어 1인 ${won(BASIC_PENSION.baseAmount * BASIC_PENSION.coupleRate)}이에요.`,
  formula: {
    title: "어떻게 계산하나요",
    steps: [
      `① 소득평가액 = 0.7 × (월 근로소득 − ${man(BASIC_PENSION.workDeduction)}) + 기타소득. 근로소득은 ${man(BASIC_PENSION.workDeduction)}을 빼고 남은 금액의 70%만 반영해요. 국민연금·사업·이자·임대소득은 그대로 들어가요.`,
      `② 재산의 소득환산액 = {(일반재산 − 기본재산액) + (금융재산 − ${man(BASIC_PENSION.financialDeduction)}) − 부채} × 4% ÷ 12. 기본재산액은 대도시 ${man(BASIC_PENSION.baseProperty.metro)}, 중소도시 ${man(BASIC_PENSION.baseProperty.city)}, 농어촌 ${man(BASIC_PENSION.baseProperty.rural)}이에요.`,
      "③ 소득인정액 = 소득평가액 + 재산의 소득환산액. 이 값이 선정기준액을 넘으면 대상이 아니에요.",
      `④ 지급액 = 기준연금액(단독 ${won(BASIC_PENSION.baseAmount)})에서 시작해, 소득인정액과 합쳐 선정기준액을 넘지 않도록 조정해요. 부부가 둘 다 받으면 각자 20%를 덜어요.`,
    ],
  },
  examples: [
    {
      title: "단독, 다른 소득 없이 대도시 집 3억 원",
      lines: [`일반재산 3억 원 − 기본재산액 ${man(BASIC_PENSION.baseProperty.metro)} = 1억 6,500만 원`, `× 4% ÷ 12 = 월 ${won(bp1.propertyConverted)}`],
      result: `소득인정액 ${won(bp1.assessed)} → 월 ${won(bp1.monthlyEach)} (전액)`,
    },
    {
      title: "단독, 대도시 집 8억 원",
      lines: [`재산의 소득환산액 월 ${won(bp2.assessed)}`, `선정기준액까지 남은 금액이 ${won(bp2.select - bp2.assessed)}뿐`],
      result: `월 ${won(bp2.monthlyEach)} — ${bp2.antiInversion ? "소득역전방지로 조정" : "전액"}`,
    },
    {
      title: "부부, 다른 소득 없이 대도시 집 6억 원",
      lines: [`재산의 소득환산액 월 ${won(bp3.assessed)}`, `부부 합계 상한 ${won(bp3.full)}`],
      result: `두 분 합계 월 ${won(bp3.monthlyTotal)} (1인 ${won(bp3.monthlyEach)})`,
    },
  ],
  changes: {
    title: "2025 → 2026 달라진 점 (2027년 금액은 고시 전)",
    rows: [
      { item: "기준연금액(단독 최대)", prev: "342,510원", now: won(BASIC_PENSION.baseAmount) },
      { item: "선정기준액(단독)", prev: "228만 원", now: man(BASIC_PENSION.selectSingle) },
      { item: "선정기준액(부부)", prev: "364만 8천 원", now: man(BASIC_PENSION.selectCouple) },
      { item: "부부 감액", prev: "각 20%", now: "각 20% (같음)" },
    ],
    note: "선정기준액이 8.3% 오르면서 소득·재산이 조금 있는 가구도 새로 대상이 될 수 있어요. 반대로 국민연금 수령액이 기준연금액의 150%(2026년 524,550원)를 넘으면 연계감액으로 줄어들 수 있어요. 2027년 기준연금액(물가 반영)과 선정기준액은 보건복지부가 1월에 고시하고, 그 전까지는 2026년 금액으로 계산해요.",
  },
  faq: [
    { q: "소득인정액은 어떻게 구하나요?", a: "월 소득평가액과 재산의 월 소득환산액을 더해요. 소득평가액은 근로소득에서 116만 원을 빼고 남은 금액의 70%에 국민연금·사업·이자소득을 더한 값이고, 재산은 지역별 기본재산액과 금융재산 2,000만 원을 뺀 뒤 부채를 차감하고 연 4%를 곱해 12개월로 나눠요." },
    { q: "집이 있으면 못 받나요?", a: "아니에요. 대도시 단독가구라면 기본재산액 1억 3,500만 원이 공제돼서, 다른 소득과 재산이 없을 때 집값이 8억 7,600만 원 이하이면 대상이에요. 재산은 시세가 아니라 시가표준액(공시가격) 기준으로 봐요." },
    { q: "부부가 둘 다 받으면 얼마인가요?", a: `각자 기준연금액의 80%를 받아서 2026년에는 1인 ${won(BASIC_PENSION.baseAmount * BASIC_PENSION.coupleRate)}, 두 분 합계 ${won(BASIC_PENSION.baseAmount * BASIC_PENSION.coupleRate * 2)}이 상한이에요. 부부 감액은 국민연금 수령과 상관없이 적용돼요.` },
    { q: "국민연금을 받으면 기초연금이 깎이나요?", a: "국민연금 급여액이 기준연금액의 150%(2026년 524,550원) 이하이면 깎이지 않아요. 그보다 많으면 가입기간에 따라 정해지는 소득재분배급여금액(A급여)에 따라 일부 줄어들 수 있어요. 정확한 금액은 국민연금공단(1355)에서 A급여를 확인해야 알 수 있어요." },
    { q: "신청은 언제, 어디서 하나요?", a: "만 65세 생일이 속한 달의 1개월 전부터 신청할 수 있어요. 주민센터를 방문하거나 복지로·정부24에서 신청하고, 소득·재산 조사를 거쳐 결정돼요. 늦게 신청하면 그 전 달 금액은 받을 수 없어요." },
    { q: "계산 결과와 실제 금액이 다른 이유는요?", a: "이 계산기는 입력한 소득과 재산으로 소득인정액을 간단히 추정해요. 실제로는 공적자료로 확인한 재산가액, 인정되는 부채, 고급 자동차·회원권, 국민연금 A급여까지 반영해서 정해져요. 그래서 결과는 참고용으로만 봐 주세요." },
  ],
  relatedCategories: ["기타복지"],
  relatedKeywords: ["기초연금", "노령연금", "저소득"],
  links: [
    { href: "/calculator/welfare", label: "복지 자격 진단" },
    { href: "/guide/after-quitting", label: "퇴사·구직 직후 지원 패키지" },
    { href: "/me", label: "내 조건 저장하고 맞춤 지원 받기" },
    { href: "/category/welfare", label: "생활·복지 지원" },
  ],
  official: { href: "https://www.bokjiro.go.kr", label: "복지로에서 기초연금 모의계산·신청" },
  checkedAt: GROWTH_CHECKED_AT,
};

// ── 전세대출 한도·이자 비교 ─────────────────────────────────
const j1 = calcJeonse({ deposit: 300_000_000, income: 40_000_000, newlywed: true, newborn: true });
const j2 = calcJeonse({ deposit: 200_000_000, income: 30_000_000 });
const j3 = calcJeonse({ deposit: 400_000_000, income: 60_000_000, region: "local", youth: true });
const line = (r: { name: string; eligible: boolean; limit: number; rate: number; monthlyInterest: number; reason: string | null }) =>
  r.eligible
    ? `${r.name} ${eok(r.limit)} · 연 ${r.rate}% · 월 ${won(r.monthlyInterest)}`
    : `${r.name} 대상 아님 (${r.reason})`;

const jeonseLoan: CalcGuide = {
  slug: "jeonse-loan",
  name: "전세대출 한도·이자 비교 계산기",
  description: `임차보증금과 부부합산 연소득을 넣으면 버팀목·청년·신혼부부·신생아 특례 전세자금대출의 한도, 금리, 월 이자를 나란히 비교해요. 보증금의 70~80% 한도와 지방 0.2%p 인하를 반영했어요.`,
  keywords: ["전세자금대출 계산기", "2027 전세대출 계산기", "버팀목 전세대출 한도", "신생아 특례 버팀목", "전세대출 금리 비교", "신혼부부 전세자금", "청년 버팀목"],
  lead: `전세자금대출은 보증금 전액을 빌려주지 않아요. 버팀목은 보증금의 70~80%와 호당 한도 중 작은 금액까지만 나오고, 소득 구간과 보증금 구간으로 금리가 정해져요. 같은 보증금이라도 신혼부부·청년·신생아 특례 상품을 쓸 수 있으면 금리가 1~2%p 낮아져 월 이자가 크게 달라져요. 이 계산기는 네 상품을 한 번에 놓고 내 조건에서 되는 것만 골라 비교해요.`,
  formula: {
    title: "어떻게 계산하나요",
    steps: [
      `① 한도 = min(상품별 호당 한도, 임차보증금 × 보증금 대비 비율). 일반 버팀목은 보증금의 70%(신혼·2자녀 이상 80%), 청년·신혼·신생아 특례는 80%예요.`,
      `② 금리 = 소득 구간과 보증금 구간으로 정해지는 변동금리(국토교통부 고시). 지방에 있는 집은 0.2%p 낮아져요. 일반 버팀목은 연 2.5~3.5%, 청년 연 2.2~3.3%, 신혼부부 연 1.9~3.3%, 신생아 특례 연 1.3~4.3%예요.`,
      `③ 월 이자 = 대출금액 × 금리 ÷ 12. 버팀목은 만기에 원금을 갚고 그동안 이자만 내는 방식이라 이 계산도 이자만 세요.`,
      "④ 자격은 소득·보증금 상한으로 먼저 걸러요. 신청인과 배우자 합산 순자산이 3억 4,500만 원 이하여야 하고, 세대주와 세대원 전원이 무주택이어야 해요.",
    ],
  },
  examples: [
    {
      title: "보증금 3억 원, 부부합산 4,000만 원, 신혼+출산 2년 이내 (수도권)",
      lines: [line(j1.results.find((r) => r.id === "general")!), line(j1.results.find((r) => r.id === "newlywed")!), line(j1.results.find((r) => r.id === "newborn")!)],
      result: j1.best ? `가장 유리한 건 ${j1.best.name} — 월 ${won(j1.best.monthlyInterest)} (일반 버팀목보다 월 ${won(j1.saving)} 적어요)` : "대상 상품 없음",
    },
    {
      title: "보증금 2억 원, 부부합산 3,000만 원, 해당 없음 (수도권)",
      lines: [line(j2.results.find((r) => r.id === "general")!), "신혼·청년·출생 조건이 없으면 일반 버팀목만 남아요"],
      result: j2.best ? `${j2.best.name} — 월 ${won(j2.best.monthlyInterest)}` : "대상 상품 없음",
    },
    {
      title: "보증금 4억 원, 부부합산 6,000만 원, 만 34세 이하 (지방)",
      lines: [line(j3.results.find((r) => r.id === "general")!), line(j3.results.find((r) => r.id === "youth")!)],
      result: j3.best ? `${j3.best.name} — 월 ${won(j3.best.monthlyInterest)}` : "대상 상품 없음",
    },
  ],
  changes: {
    title: "2025년 6월 대책 이후 달라진 점",
    rows: [
      { item: "신생아 특례 버팀목 한도", prev: "3억 원", now: eok(JEONSE.products.newborn.limit.capital) },
      { item: "신혼부부전용 한도(수도권)", prev: "3억 원", now: eok(JEONSE.products.newlywed.limit.capital) },
      { item: "버팀목 금리", prev: "연 2.3~3.3%", now: "연 2.5~3.5% (지방 0.2%p 인하)" },
      { item: "순자산 기준", prev: "3억 4,500만 원", now: "같음" },
    ],
    note: "2025년 6월 27일 가계부채 관리 강화 방안으로 신생아 특례와 신혼부부전용 한도가 줄었어요. 그 전에 임대차 계약을 맺었다면 종전 한도가 적용될 수 있으니 수탁은행에 확인해 주세요. 금리는 2026년 10월 고시 변동금리 기준이라, 대출 신청 때 주택도시기금 사이트에서 그날 금리를 꼭 확인해 주세요.",
  },
  faq: [
    { q: "버팀목과 신생아 특례는 무엇이 다른가요?", a: "버팀목은 무주택 세대주면 신청할 수 있는 기본 상품이고, 신생아 특례는 대출 접수일 기준 2년 안에 아이를 낳거나 입양한 가구만 쓰는 상품이에요. 신생아 특례는 한도가 2.4억 원으로 더 크고 금리도 낮은 구간이 있지만, 소득·보증금 상한이 있어요." },
    { q: "한도는 어떻게 정해지나요?", a: "상품별 호당 한도와 임차보증금의 70~80% 중 작은 금액이에요. 예를 들어 수도권 일반 버팀목은 1억 2,000만 원과 보증금의 70% 중 작은 값이라, 보증금 1억 5,000만 원이면 1억 500만 원까지 나와요." },
    { q: "소득이 기준을 넘으면 아예 안 되나요?", a: "일반·청년 버팀목은 부부합산 5,000만 원(2자녀 이상 6,000만 원, 신혼 7,500만 원)이 기준이에요. 신혼부부전용은 7,500만 원, 신생아 특례는 1억 3,000만 원(맞벌이 2억 원)까지예요. 기준을 넘으면 다른 상품을 봐야 해요." },
    { q: "월 이자만 계산하는 이유는요?", a: "버팀목 전세자금대출은 2년 단위로 기한을 연장하면서 만기에 원금을 한 번에 갚고, 그동안 이자만 내는 만기일시상환 방식이에요. 그래서 매달 나가는 돈은 이자예요. 원금을 조금씩 갚는 상환 방식과는 금액이 달라요." },
    { q: "우대금리를 받으면 얼마나 줄어드나요?", a: "기초생활수급·차상위·한부모는 1.0%p, 다자녀 0.7%p, 2자녀 0.5%p, 1자녀 0.3%p, 장애인·다문화·고령자 0.2%p 가운데 하나를 받고, 부동산 전자계약 0.1%p·신청액이 한도의 30% 이하일 때 0.2%p 같은 추가 우대가 붙어요. 합계 상한은 0.5%p(수급·차상위·한부모 1.0%p, 다자녀 0.7%p)이고 최종 금리는 연 1.0% 아래로 내려가지 않아요." },
    { q: "언제 신청해야 하나요?", a: "신규 계약은 임대차계약서상 잔금 지급일과 주민등록 전입일 중 빠른 날부터 3개월 안에 신청해야 해요. 갱신 계약은 갱신일부터 3개월 안이에요. 계약금 5% 이상을 먼저 내고 계약서를 갖춘 상태여야 해요." },
    { q: "전세보증금 반환보증도 따로 드나요?", a: "네, 전세자금대출과 별개예요. HUG·HF 전세보증금반환보증은 집주인이 보증금을 돌려주지 못할 때를 대비하는 상품으로, 보증료를 내고 가입해요. 대출을 받으면 보증 가입이 조건인 경우가 많아요." },
  ],
  relatedCategories: ["주거", "청년"],
  relatedKeywords: ["버팀목", "전세자금대출", "신생아 특례", "청년 전세", "전세"],
  links: [
    { href: "/calculator/apartment", label: "청약 가점 계산기" },
    { href: "/compare/jeonse-loan", label: "버팀목 vs 신생아 특례 비교" },
    { href: "/guide/jeonse-home", label: "전세·내집마련 준비 패키지" },
    { href: "/category/housing", label: "주거 지원사업" },
  ],
  official: { href: "https://nhuf.molit.go.kr", label: "주택도시기금에서 한도·금리 확인" },
  checkedAt: GROWTH_CHECKED_AT,
};

// ── 연봉 실수령액 (2026-12-20 추가) ─────────────────────────────
const sal1 = calcSalary({ annualPay: 30_000_000 }, { year: RULES_YEAR, ...INSURANCE });
const sal2 = calcSalary({ annualPay: 45_000_000 }, { year: RULES_YEAR, ...INSURANCE });
const sal3 = calcSalary({ annualPay: 60_000_000, dependents: 4, children: 2 }, { year: RULES_YEAR, ...INSURANCE });

const salary: CalcGuide = {
  slug: "salary",
  name: "연봉 실수령액 계산기",
  description: `연봉을 넣으면 ${RULES_YEAR}년 4대 보험료(국민연금 ${pct(INSURANCE.pension, 1)})와 예상 소득세를 빼고 매달 통장에 들어오는 실수령액을 계산해요. 식대 비과세와 부양가족 수도 반영해요.`,
  keywords: [`${RULES_YEAR} 연봉 실수령액`, `${RULES_YEAR} 연봉 실수령액 계산기`, "연봉 실수령액표", "월급 실수령액 계산기", "세후 월급", "4대보험 공제"],
  lead: `연봉이 같아도 통장에 들어오는 돈은 국민연금·건강보험·장기요양보험·고용보험과 소득세·지방소득세를 뺀 금액이에요. ${RULES_YEAR}년에는 국민연금 보험료율이 ${pct(INSURANCE.pension, 1)}로, 장기요양보험료가 건강보험료의 ${pct(INSURANCE.longTermOfHealth)}로 올라 같은 연봉이라도 작년보다 조금 덜 받아요. 이 계산기는 1년 치 세금을 계산해 12로 나눈 예상값이라, 회사가 간이세액표로 떼는 금액과 몇천 원 다를 수 있어요.`,
  formula: {
    title: "어떻게 계산하나요",
    steps: [
      "① 세전 월급 = 연봉 ÷ 12. 식대(월 20만 원까지) 같은 비과세 수당은 보험료·세금 계산에서 빠져요.",
      `② 4대 보험 = 국민연금 ${pct(INSURANCE.pension / 2)} + 건강보험 ${pct(INSURANCE.health / 2, 3)} + 장기요양(건강보험료의 ${pct(INSURANCE.longTermOfHealth)}) + 고용보험 ${pct(INSURANCE.employWorker, 1)} — 모두 근로자 부담분이에요.`,
      "③ 소득세 = (총급여 − 근로소득공제 − 기본공제 150만 원 × 부양가족 − 4대 보험료)에 기본세율을 곱하고, 근로소득세액공제·자녀세액공제를 뺀 1년 세금 ÷ 12.",
      "④ 지방소득세 = 소득세의 10%. 실수령액 = 세전 월급 − ② − ③ − ④.",
    ],
  },
  examples: [
    { title: "연봉 3,000만 원, 식대 20만 원, 1인", lines: [`4대 보험 ${won(sal1.insurance)} · 소득세 ${won(sal1.incomeTax)} · 지방소득세 ${won(sal1.localTax)}`], result: `월 실수령 약 ${won(sal1.monthlyNet)}` },
    { title: "연봉 4,500만 원, 식대 20만 원, 1인", lines: [`4대 보험 ${won(sal2.insurance)} · 소득세 ${won(sal2.incomeTax)} · 지방소득세 ${won(sal2.localTax)}`], result: `월 실수령 약 ${won(sal2.monthlyNet)}` },
    { title: "연봉 6,000만 원, 4인 가족(자녀 2명)", lines: [`4대 보험 ${won(sal3.insurance)} · 소득세 ${won(sal3.incomeTax)} · 지방소득세 ${won(sal3.localTax)}`], result: `월 실수령 약 ${won(sal3.monthlyNet)}` },
  ],
  changes: {
    title: `${INSURANCE_PREV.year} → ${RULES_YEAR} 월급에서 달라지는 것`,
    rows: [
      { item: "국민연금 (본인)", prev: pct(INSURANCE_PREV.pension / 2), now: pct(INSURANCE.pension / 2) },
      { item: "장기요양 (건보료 대비)", prev: pct(INSURANCE_PREV.longTermOfHealth), now: pct(INSURANCE.longTermOfHealth) },
      { item: "건강보험 (본인)", prev: pct(INSURANCE_PREV.health / 2, 3), now: `${pct(INSURANCE.health / 2, 3)} (동결)` },
      { item: "고용보험 (본인)", prev: pct(INSURANCE.employWorker, 1), now: `${pct(INSURANCE.employWorker, 1)} (인상안 확정 전)` },
    ],
    note: "소득세율·근로소득공제는 바뀌지 않았어요. 고용보험료율을 2.0%(근로자 1.0%)로 올리는 정부안이 확정되면 실수령액이 조금 더 줄어요.",
  },
  faq: [
    { q: "회사 급여명세서와 소득세가 왜 다른가요?", a: "회사는 국세청 근로소득 간이세액표로 매달 소득세를 떼요. 이 계산기는 1년 세금을 계산해 12로 나눠서, 간이세액표와 몇천 원 차이가 날 수 있어요. 또 간이세액표는 80%·100%·120% 중 고를 수 있어서 회사마다 다를 수 있어요. 차이는 연말정산에서 맞춰져요." },
    { q: "부양가족에는 누가 들어가나요?", a: "본인과, 소득이 연 100만 원(근로소득만 있으면 총급여 500만 원) 이하인 배우자·만 20세 이하 자녀·만 60세 이상 부모님 등이에요. 맞벌이라면 자녀는 한 사람만 넣을 수 있어요." },
    { q: "성과급을 받으면 어떻게 되나요?", a: "성과급을 받은 달에는 그만큼 소득세와 보험료가 더 빠져요. 건강보험료는 다음 해 4월 정산 때 더 낼 수도 있어요. 이 계산기는 매달 같은 월급을 기준으로 해요." },
    { q: "식대 비과세는 얼마까지인가요?", a: "회사가 주는 식대는 월 20만 원까지 소득세와 4대 보험료가 붙지 않아요. 회사에서 밥을 따로 주면서 식대도 주면 비과세가 안 될 수 있어요." },
  ],
  relatedCategories: [],
  relatedKeywords: ["청년", "자산형성", "도약계좌", "내일저축"],
  links: [
    { href: "/calculator/health-insurance", label: "4대 보험료 계산기" },
    { href: "/calculator/year-end-tax", label: "연말정산 환급 예상 계산기" },
    { href: "/calculator/weekly-holiday-pay", label: "주휴수당·알바 월급 계산기" },
    { href: "/calculator/severance", label: "퇴직금 계산기" },
  ],
  official: { href: "https://www.nts.go.kr", label: "국세청 근로소득 간이세액표" },
  checkedAt: "2026-12-20",
};

// ── 주휴수당·알바 월급 (2026-12-20 추가) ──────────────────────────
const pt1 = calcPartTime({ hourly: UNEMPLOYMENT.minWageHourly, weeklyHours: 20 }, UNEMPLOYMENT.minWageHourly);
const pt2 = calcPartTime({ hourly: 11_000, weeklyHours: 15 }, UNEMPLOYMENT.minWageHourly);
const pt3 = calcPartTime({ hourly: UNEMPLOYMENT.minWageHourly, weeklyHours: 12 }, UNEMPLOYMENT.minWageHourly);
const ptFull = calcPartTime({ hourly: UNEMPLOYMENT.minWageHourly, weeklyHours: 40 }, UNEMPLOYMENT.minWageHourly);

const weeklyHolidayPay: CalcGuide = {
  slug: "weekly-holiday-pay",
  name: "주휴수당·알바 월급 계산기",
  description: `시급과 근무시간을 넣으면 ${RULES_YEAR}년 최저시급 ${won(UNEMPLOYMENT.minWageHourly)} 기준으로 주휴수당과 한 달 월급을 계산해요. 3.3%·4대 보험을 뗀 금액도 볼 수 있어요.`,
  keywords: [`${RULES_YEAR} 주휴수당 계산기`, `${RULES_YEAR} 최저시급`, "알바 월급 계산기", "주휴수당 조건", "시급 월급 환산", "최저임금 월급"],
  lead: `주휴수당은 1주에 15시간 이상 일하기로 한 사람이 그 주를 다 일하면 하루치 임금을 더 받는 돈이에요. 아르바이트도 똑같이 받아요. ${RULES_YEAR}년 최저시급은 ${won(UNEMPLOYMENT.minWageHourly)}이고, 주 40시간 일하면 주휴수당을 넣어 한 달 ${ptFull.monthlyHours}시간, ${won(ptFull.monthlyGross)}이 최저 월급이에요.`,
  formula: {
    title: "어떻게 계산하나요",
    steps: [
      "① 1주 근무시간 = 하루 근무시간(휴게시간 빼고) × 1주 근무일.",
      "② 주휴시간 = 1주 근무시간 ÷ 40 × 8시간 (주 40시간 이상은 8시간). 주 15시간이 안 되면 0이에요.",
      "③ 주휴수당 = 주휴시간 × 시급.",
      "④ 한 달 월급 = (1주 근무시간 + 주휴시간) × 4.345주(365 ÷ 7 ÷ 12) × 시급. 주 40시간이면 209시간이에요.",
    ],
  },
  examples: [
    { title: `최저시급, 하루 4시간 × 주 5일 (주 20시간)`, lines: [`주휴 4시간 → 1주 주휴수당 ${won(pt1.weeklyHoliday)}`, `한 달 ${pt1.monthlyHours}시간`], result: `월 ${won(pt1.monthlyGross)}` },
    { title: "시급 11,000원, 하루 5시간 × 주 3일 (주 15시간)", lines: [`주휴 3시간 → 1주 주휴수당 ${won(pt2.weeklyHoliday)}`, `한 달 ${pt2.monthlyHours}시간`], result: `월 ${won(pt2.monthlyGross)}` },
    { title: "최저시급, 하루 4시간 × 주 3일 (주 12시간)", lines: ["주 15시간이 안 돼 주휴수당 없음", `한 달 ${pt3.monthlyHours}시간`], result: `월 ${won(pt3.monthlyGross)}` },
  ],
  changes: {
    title: `${UNEMPLOYMENT_PREV.year} → ${RULES_YEAR} 달라진 점`,
    rows: [
      { item: "최저시급", prev: won(UNEMPLOYMENT_PREV.minWageHourly), now: won(UNEMPLOYMENT.minWageHourly) },
      { item: "주 40시간 월급 (209시간)", prev: won(UNEMPLOYMENT_PREV.minWageHourly * 209), now: won(UNEMPLOYMENT.minWageHourly * 209) },
      { item: "주휴수당 조건", prev: "주 15시간 이상", now: "같음" },
    ],
    note: `${RULES_YEAR}년 최저임금은 최저임금위원회가 2026년 7월 의결하고 고용노동부가 8월 5일 고시했어요(2027년 1월 1일~12월 31일). 수습 3개월은 90%까지 줄 수 있지만, 1년 미만 계약이나 단순노무직은 줄일 수 없어요.`,
  },
  faq: [
    { q: "알바도 주휴수당을 받나요?", a: "네. 1주 소정근로시간이 15시간 이상이고 그 주에 정한 날을 모두 일했다면, 아르바이트·단기 계약도 받아요. 사업장이 5명 미만이어도 받아요." },
    { q: "마지막 주에도 받나요?", a: "그 주를 다 일했더라도 다음 주에 일하기로 한 날이 없으면(그 주로 그만두면) 마지막 주 주휴수당은 없다고 보는 게 고용노동부 해석이에요." },
    { q: "3.3%를 떼는 건 뭔가요?", a: "근로계약이 아니라 사업소득(프리랜서)으로 처리할 때 소득세 3%와 지방소득세 0.3%를 떼는 거예요. 실제로 사장님 지시를 받고 정해진 시간에 일했다면 근로자라 4대 보험과 주휴수당을 받을 수 있어요." },
    { q: "주 40시간 넘게 일하면요?", a: "5명 이상 사업장이면 주 40시간을 넘긴 시간에 시급의 1.5배를 줘야 해요. 이 계산기는 40시간까지만 계산해요." },
  ],
  relatedCategories: ["청년"],
  relatedKeywords: ["청년", "구직", "아르바이트", "근로"],
  links: [
    { href: "/calculator/salary", label: "연봉 실수령액 계산기" },
    { href: "/calculator/unemployment", label: "실업급여 계산기" },
    { href: "/calculator/earned-income", label: "근로장려금 계산기" },
    { href: "/category/youth", label: "청년 지원사업" },
  ],
  official: { href: "https://www.minimumwage.go.kr", label: "최저임금위원회 최저임금 안내" },
  checkedAt: "2026-12-20",
};

// ── 연말정산 환급 예상 (2026-12-20 추가) ──────────────────────────
const PREV_RULES = { ...INSURANCE, year: INSURANCE_PREV.year, health: INSURANCE_PREV.health, longTermOfHealth: INSURANCE_PREV.longTermOfHealth, pension: INSURANCE_PREV.pension };
function yearEndExample(totalPay: number, extra: Parameters<typeof calcYearEnd>[0] = { totalPay }) {
  const ins = estimateYearInsurance(totalPay, PREV_RULES);
  return calcYearEnd({ ...extra, totalPay, pensionPaid: ins.pension, insurancePaid: ins.insurance });
}
const ye1 = yearEndExample(35_000_000, { totalPay: 35_000_000, debitCard: 12_000_000, prepaid: null });
const ye2 = yearEndExample(50_000_000, { totalPay: 50_000_000, creditCard: 15_000_000, debitCard: 3_000_000, pensionSavings: 4_000_000, prepaid: null });
const ye3 = yearEndExample(60_000_000, { totalPay: 60_000_000, dependents: 4, children: 2, cardChildren: 2, creditCard: 20_000_000, medical: 3_000_000, prepaid: null });
const refundText = (r: ReturnType<typeof calcYearEnd>) => (r.refund >= 0 ? `약 ${won(r.refund)} 환급` : `약 ${won(-r.refund)} 추가 납부`);

const yearEndTax: CalcGuide = {
  slug: "year-end-tax",
  name: "연말정산 환급 예상 계산기",
  description: "총급여와 카드 사용액·연금저축·월세·의료비를 넣으면 2027년 1~2월 연말정산(2026년 귀속) 예상 환급액을 계산해요. 2026년 귀속부터 늘어난 카드 공제 한도도 반영했어요.",
  keywords: ["2027 연말정산 계산기", "연말정산 환급 예상", "2026년 귀속 연말정산", "13월의 월급", "연말정산 카드 공제", "연금저축 세액공제"],
  lead: "연말정산은 한 해 동안 월급에서 미리 뗀 소득세와 실제로 내야 할 세금을 맞춰 보는 거예요. 미리 뗀 세금이 더 많으면 돌려받고, 적으면 더 내요. 카드를 많이 쓰거나 연금저축·월세·의료비가 있으면 세금이 줄어 돌려받는 돈이 커져요. 이 계산기는 주요 공제만 넣은 어림값이라 실제 결과는 회사 연말정산으로 확인해 주세요.",
  formula: {
    title: "어떻게 계산하나요",
    steps: [
      "① 과세표준 = 총급여 − 근로소득공제 − 기본공제(1명 150만 원) − 국민연금·건강·고용보험료 − 신용카드 등 공제.",
      "② 산출세액 = 과세표준 × 기본세율(6~45%) − 누진공제.",
      "③ 결정세액 = 산출세액 − 근로소득세액공제 − 자녀세액공제 − 연금계좌세액공제 − 보험·의료·교육·월세 세액공제(없으면 표준세액공제 13만 원).",
      "④ 환급액 = 이미 낸 소득세 − 결정세액, 그리고 지방소득세 10%만큼 더하거나 빼요.",
    ],
  },
  examples: [
    { title: "총급여 3,500만 원, 체크카드 1,200만 원", lines: [`카드 공제 ${won(ye1.card)} · 결정세액 ${won(ye1.determined)}`], result: refundText(ye1) },
    { title: "총급여 5,000만 원, 신용카드 1,500만·체크 300만, 연금저축 400만 원", lines: [`카드 공제 ${won(ye2.card)} · 연금저축 세액공제 ${won(ye2.pensionCredit)}`], result: refundText(ye2) },
    { title: "총급여 6,000만 원, 4인(자녀 2명), 신용카드 2,000만·의료비 300만 원", lines: [`자녀세액공제 ${won(ye3.childCredit)} · 결정세액 ${won(ye3.determined)}`], result: refundText(ye3) },
  ],
  changes: {
    title: "2025년 귀속 → 2026년 귀속 달라진 점",
    rows: [
      { item: "카드 공제 한도 (총급여 7,000만 이하)", prev: "300만 원", now: "자녀 1명 350만·2명 이상 400만 원" },
      { item: "카드 공제 한도 (7,000만 초과)", prev: "250만 원", now: "자녀 1명 275만·2명 이상 300만 원" },
      { item: "보육수당 비과세", prev: "근로자 1명당 월 20만 원", now: "자녀 1명당 월 20만 원" },
      { item: "예체능 학원비 교육비 공제", prev: "취학 전 아동만", now: "만 9세 미만(초2 이하)까지" },
      { item: "자녀세액공제 나이", prev: "만 8세 이상", now: "만 9세 이상" },
    ],
    note: "예시의 환급액은 '이미 낸 세금'을 공제 없는 1년의 세금으로 어림한 값이에요. 출처: 국세청 2026년 귀속 연말정산 안내(2026.12.16).",
  },
  faq: [
    { q: "이미 낸 세금은 어디서 보나요?", a: "급여명세서의 소득세를 1년 치 더하거나, 홈택스 '지급명세서 등 제출내역'에서 볼 수 있어요. 1월에 회사가 연말정산을 시작하면 '기납부세액'으로 나와요." },
    { q: "카드는 언제부터 공제되나요?", a: "1년 카드 사용액이 총급여의 25%를 넘어야 그 넘는 부분부터 공제돼요. 25%까지는 신용카드든 체크카드든 공제가 없어서, 25%를 넘긴 뒤엔 공제율이 높은 체크카드·현금영수증을 쓰는 게 유리해요." },
    { q: "월세 세액공제는 누가 받나요?", a: "총급여 8,000만 원 이하 무주택 세대주(세대원도 일부 가능)가 전용 85㎡(2026년 귀속부터 자녀 3명 이상은 100㎡) 이하 또는 기준시가 4억 원 이하 주택에 살면서 월세를 냈다면 받아요. 주민등록 주소가 그 집이어야 해요." },
    { q: "계산기 결과와 실제가 다를 수 있나요?", a: "네. 전통시장·대중교통 추가 공제, 주택자금 공제, 기부금, 출산·입양 세액공제는 넣지 않았고, 4대 보험료는 총급여로 어림했어요. 홈택스 연말정산 간소화 자료로 회사에서 하는 결과가 정확해요." },
  ],
  relatedCategories: [],
  relatedKeywords: ["세액공제", "월세", "청년 월세", "연금저축", "자녀"],
  links: [
    { href: "/calculator/salary", label: "연봉 실수령액 계산기" },
    { href: "/calculator/earned-income", label: "근로장려금 계산기" },
    { href: "/calculator/health-insurance", label: "4대 보험료 계산기" },
    { href: "/category/welfare", label: "생활·복지 지원" },
  ],
  official: { href: "https://www.hometax.go.kr", label: "홈택스 연말정산 간소화·모의계산" },
  checkedAt: "2026-12-20",
};

export const CALC_GUIDES: Record<string, CalcGuide> = {
  unemployment,
  "parental-leave": parentalLeave,
  "health-insurance": healthInsurance,
  severance,
  apartment,
  welfare,
  "earned-income": earnedIncome,
  "basic-pension": basicPension,
  "jeonse-loan": jeonseLoan,
  salary,
  "weekly-holiday-pay": weeklyHolidayPay,
  "year-end-tax": yearEndTax,
};

export function calcGuide(slug: string): CalcGuide {
  const g = CALC_GUIDES[slug];
  if (!g) throw new Error(`계산기 해설 없음: ${slug}`);
  return g;
}
