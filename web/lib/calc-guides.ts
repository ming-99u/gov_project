/**
 * 계산기 해설 — 계산식, 사례 3개, 연도별 변경점, 자주 묻는 질문, 이어서 볼 곳.
 *
 * 사례 금액은 lib/calc-rules.ts 의 같은 함수로 계산한다 → 법정 수치를 고치면 해설도 함께 맞춰진다.
 * 사실은 공식 고시·법령 기준으로 쓰고, 개인별로 달라지는 부분은 "달라질 수 있어요"로 남긴다.
 */
import {
  BENEFIT_DAYS,
  INSURANCE,
  INSURANCE_PREV,
  LEAVE_BOTH,
  LEAVE_STANDARD,
  RULES_YEAR,
  UNEMPLOYMENT,
  UNEMPLOYMENT_PREV,
  calcInsurance,
  calcParentalLeave,
  calcSeverancePay,
  calcSeveranceTax,
  calcUnemployment,
  unemploymentLower,
} from "./calc-rules";
import { BASE_MONTHLY_INCOME, BENEFIT_THRESHOLDS, YEAR as MEDIAN_YEAR } from "./eligibility";

const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
const man = (n: number) => `${(Math.round(n / 1000) / 10).toLocaleString("ko-KR")}만 원`;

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
  links: { href: string; label: string }[];
  official: { href: string; label: string };
  /** 표가 필요한 계산기 (복지 자격 진단의 가구원 수별 중위소득표) */
  table?: { caption: string; head: string[]; rows: string[][] };
}

// ── 실업급여 ───────────────────────────────────────────────
const u1 = calcUnemployment({ monthlyWage: 2_500_000, insuredYears: 2, over50: false });
const u2 = calcUnemployment({ monthlyWage: 4_000_000, insuredYears: 6, over50: false });
const u3 = calcUnemployment({ monthlyWage: 3_000_000, insuredYears: 12, over50: true });
const uLower = unemploymentLower(8);
const uLowerPrev = unemploymentLower(8, UNEMPLOYMENT_PREV.minWageHourly);

const unemployment: CalcGuide = {
  slug: "unemployment",
  name: "실업급여 계산기",
  description: `월급·고용보험 가입 기간·나이를 넣으면 ${RULES_YEAR}년 기준 실업급여(구직급여) 하루 금액, 받는 기간, 총액을 계산해요. 하루 상한 ${won(UNEMPLOYMENT.dailyUpper)}, 하한 ${won(uLower)}을 반영했어요.`,
  keywords: [`실업급여 계산기 ${RULES_YEAR}`, "구직급여 계산", "실업급여 조건", "실업급여 수급기간", "실업급여 상한액", "실업급여 하한액"],
  lead: `실업급여(정식 이름은 구직급여)는 회사를 그만둔 뒤 다시 일자리를 찾는 동안 고용보험에서 받는 돈이에요. 금액은 퇴직 전 평균임금의 60%인데, ${RULES_YEAR}년에는 하루 ${won(uLower)}보다 적게 주지 않고 ${won(UNEMPLOYMENT.dailyUpper)}보다 많이 주지 않아요. 그래서 월급이 아주 적거나 많으면 계산 결과가 상한·하한에 맞춰져요. 받는 기간은 고용보험에 가입한 기간과 나이에 따라 120일에서 270일까지 달라요.`,
  formula: {
    title: "어떻게 계산하나요",
    steps: [
      "① 평균임금(하루) = 퇴직 전 3개월 동안 받은 임금 총액 ÷ 그 3개월의 날짜 수(약 91일). 기본급과 매달 받는 수당이 들어가요.",
      `② 구직급여 하루 금액 = 평균임금 × 60%. 단, 하한(최저시급 ${won(UNEMPLOYMENT.minWageHourly)} × 80% × 하루 소정근로시간)과 상한(${won(UNEMPLOYMENT.dailyUpper)}) 사이로 맞춰요. 하루 8시간 근무면 하한은 ${won(uLower)}이에요.`,
      `③ 받는 기간 = 고용보험 가입 기간 × 이직 당시 나이로 정해진 일수. 50세 미만은 ${BENEFIT_DAYS.map((b) => b[1]).join("·")}일, 50세 이상과 장애인은 ${BENEFIT_DAYS.map((b) => b[2]).join("·")}일이에요.`,
      "④ 총액 = 하루 금액 × 받는 기간. 실제로는 4주(28일)마다 실업 인정을 받고 그만큼씩 나눠서 들어와요.",
    ],
  },
  examples: [
    {
      title: "월급 250만 원, 2년 근무, 40세",
      lines: [`평균임금 × 60% = 하루 ${won(u1.rawDaily)} → 하한보다 적어서 하한 ${won(u1.dailyBenefit)}을 받아요.`, `가입 기간 1~3년, 50세 미만 → ${u1.days}일`],
      result: `총 ${won(u1.total)} (한 달 약 ${man(u1.monthly)})`,
    },
    {
      title: "월급 400만 원, 6년 근무, 45세",
      lines: [`평균임금 × 60% = 하루 ${won(u2.rawDaily)} → 상한을 넘어서 ${won(u2.dailyBenefit)}을 받아요.`, `가입 기간 5~10년, 50세 미만 → ${u2.days}일`],
      result: `총 ${won(u2.total)} (한 달 약 ${man(u2.monthly)})`,
    },
    {
      title: "월급 300만 원, 12년 근무, 52세",
      lines: [`평균임금 × 60% = 하루 ${won(u3.rawDaily)} → 하한 ${won(u3.dailyBenefit)}을 받아요.`, `가입 기간 10년 이상, 50세 이상 → ${u3.days}일`],
      result: `총 ${won(u3.total)} (한 달 약 ${man(u3.monthly)})`,
    },
  ],
  changes: {
    title: `${UNEMPLOYMENT_PREV.year} → ${RULES_YEAR} 달라진 점`,
    rows: [
      { item: "최저시급", prev: won(UNEMPLOYMENT_PREV.minWageHourly), now: won(UNEMPLOYMENT.minWageHourly) },
      { item: "하루 하한액(8시간)", prev: won(uLowerPrev), now: won(uLower) },
      { item: "하루 상한액", prev: won(UNEMPLOYMENT_PREV.dailyUpper), now: won(UNEMPLOYMENT.dailyUpper) },
    ],
    note: `최저임금이 오르면서 하한액(${won(uLower)})이 옛 상한액(${won(UNEMPLOYMENT_PREV.dailyUpper)})보다 높아져, 상한액도 함께 올랐어요. ${RULES_YEAR}년 1월 1일 이후 그만둔 사람부터 적용돼요. 신청한 날이 아니라 그만둔 날이 기준이에요.`,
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
  relatedCategories: [], // 실업급여와 맞는 분류(취업·일자리)가 아직 없다 — 억지로 청년·생활복지를 붙이지 않는다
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
  keywords: [`육아휴직 급여 계산기 ${RULES_YEAR}`, "육아휴직 급여 상한", "6+6 부모육아휴직제", "육아휴직 급여 신청", "육아휴직 사후지급금"],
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
    note: `${RULES_YEAR}년에는 금액 기준이 2025년과 같아요. 사후지급금 폐지는 2025년 1월 1일 이후 휴직을 시작한 사람부터 적용돼요.`,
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
  keywords: [`건강보험료 계산기 ${RULES_YEAR}`, `${RULES_YEAR} 건강보험료율`, "장기요양보험료율", "4대보험 계산기", "국민연금 보험료율", "월급 실수령액"],
  lead: `직장인 월급에서는 건강보험료, 장기요양보험료, 고용보험료, 국민연금 네 가지가 빠져요. 모두 월급(정확히는 비과세 수당을 뺀 보수월액)에 요율을 곱해 정하고, 회사와 절반씩 나눠 내요. ${RULES_YEAR}년에는 건강보험료율이 ${pct(INSURANCE.health)}로, 국민연금 보험료율이 ${pct(INSURANCE.pension, 1)}로 올라서 같은 월급이라도 작년보다 조금 더 빠져요.`,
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
      { item: "국민연금 기준소득월액 상한", prev: man(INSURANCE_PREV.pensionCap), now: `${man(INSURANCE.pensionCap)} (2026년 7월~)` },
    ],
    note: "국민연금 보험료율은 2026년부터 2033년까지 매년 0.5%p씩 올라 13%가 돼요. 고용보험 근로자 부담(0.9%)은 그대로예요.",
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
  description: `입사일·퇴사일·월급을 넣으면 퇴직금과 퇴직소득세, 세후 실수령액을 계산해요. ${RULES_YEAR}년 퇴직소득세 기준(근속연수공제·환산급여공제)을 반영했어요.`,
  keywords: [`퇴직금 계산기 ${RULES_YEAR}`, "퇴직금 계산 방법", "퇴직소득세 계산", "평균임금 계산", "퇴직금 세금", "IRP 퇴직금"],
  lead: "퇴직금은 1년 이상, 주 15시간 이상 일한 근로자가 회사를 그만둘 때 받는 돈이에요. 근속 1년마다 30일분의 평균임금을 받는다고 생각하면 쉬워요. 받은 퇴직금에는 퇴직소득세가 붙는데, 오래 일할수록 공제가 커서 세율이 낮아져요. 이 계산기는 퇴직금과 세금(지방소득세 포함)을 함께 계산해 실제로 손에 쥐는 금액을 보여 줘요.",
  formula: {
    title: "어떻게 계산하나요",
    steps: [
      "① 평균임금(하루) = (퇴직 전 3개월 임금 + 1년 상여금 × 3/12 + 연차수당 × 3/12) ÷ 그 3개월 날짜 수(약 91일)",
      "② 퇴직금 = 평균임금 × 30일 × (재직일수 ÷ 365)",
      "③ 퇴직소득세: 퇴직금 − 근속연수공제 → 12배 하고 근속연수로 나눠 '환산급여' → 환산급여공제를 뺀 금액에 기본세율 → 다시 12로 나누고 근속연수를 곱해요(연분연승).",
      "④ 근속연수공제: 5년 이하 연 100만 원, 6~10년 500만 원 + 초과 연수 × 200만 원, 11~20년 1,500만 원 + 초과 연수 × 250만 원, 20년 초과 4,000만 원 + 초과 연수 × 300만 원. 1년이 안 되는 기간은 1년으로 봐요.",
      "⑤ 지방소득세로 퇴직소득세의 10%가 더 붙어요.",
    ],
  },
  examples: [
    { title: "월급 300만 원, 3년 근무", lines: [`퇴직금 ${won(v1.severance)}`, `퇴직소득세(지방세 포함) ${won(v1.tax)}`], result: `실수령 약 ${won(v1.net)}` },
    { title: "월급 400만 원 + 연 상여 600만 원, 7년 근무", lines: [`퇴직금 ${won(v2.severance)}`, `퇴직소득세(지방세 포함) ${won(v2.tax)}`], result: `실수령 약 ${won(v2.net)}` },
    { title: "월급 500만 원, 15년 근무", lines: [`퇴직금 ${won(v3.severance)}`, `퇴직소득세(지방세 포함) ${won(v3.tax)}`], result: `실수령 약 ${won(v3.net)}` },
  ],
  changes: {
    title: `${RULES_YEAR}년 기준과 이 계산기의 수정 사항`,
    rows: [
      { item: "근속연수공제 (5년 이하)", prev: "연 30만 원 (2022년까지)", now: "연 100만 원" },
      { item: "근속연수공제 (6~10년)", prev: "150만 + 연 50만 원", now: "500만 + 연 200만 원" },
      { item: "근속연수공제 (11~20년)", prev: "400만 + 연 80만 원", now: "1,500만 + 연 250만 원" },
      { item: "근속연수공제 (20년 초과)", prev: "1,200만 + 연 120만 원", now: "4,000만 + 연 300만 원" },
    ],
    note: `${RULES_YEAR}년에 퇴직금·퇴직소득세 계산식은 바뀌지 않았어요. 이 계산기는 2026년 11월에 2023년 이후 퇴직분 근속연수공제와 환산급여공제 구간을 바로잡아, 이전보다 세금이 정확하게(대체로 더 적게) 나와요.`,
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
  keywords: [`청약 가점 계산기 ${RULES_YEAR}`, "청약 가점 계산", "청약 가점표", "무주택 기간 점수", "부양가족 점수", "청약통장 가입기간 점수"],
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
      { item: "가점 항목·배점", prev: "84점 만점", now: `${RULES_YEAR}년에도 같음` },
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
  links: [
    { href: "/category/housing", label: "주거 지원사업" },
    { href: "/category/youth", label: "청년 지원사업" },
    { href: "/calculator/welfare", label: "복지 자격 진단" },
  ],
  official: { href: "https://www.applyhome.co.kr", label: "청약홈에서 가점 확인·청약 신청" },
};

// ── 복지 자격 진단 ─────────────────────────────────────────
const median = Object.entries(BASE_MONTHLY_INCOME).map(([n, v]) => [Number(n), v] as const);
const pctOf = (v: number, p: number) => won(Math.floor((v * p) / 100));

const welfare: CalcGuide = {
  slug: "welfare",
  name: "복지 자격 진단",
  description: `가구원 수와 소득을 넣으면 ${MEDIAN_YEAR}년 기준 중위소득 대비 몇 %인지 알려 주고, 받을 수 있는 지원사업을 골라 줘요. 가구원 수별 중위소득표도 함께 볼 수 있어요.`,
  keywords: [`${MEDIAN_YEAR} 기준 중위소득`, "중위소득 계산기", "기준 중위소득표", "복지 자격 확인", "생계급여 기준", "주거급여 기준"],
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
      { item: "1인 가구 기준 중위소득", prev: "2,392,013원", now: won(BASE_MONTHLY_INCOME[1]) },
      { item: "4인 가구 기준 중위소득", prev: "6,097,773원", now: won(BASE_MONTHLY_INCOME[4]) },
      { item: "인상률(4인)", prev: "6.42%", now: "6.51%" },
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
  links: [
    { href: "/me", label: "내 조건 저장하고 맞춤 지원 받기" },
    { href: "/category/welfare", label: "생활·복지 지원" },
    { href: "/category/housing", label: "주거 지원사업" },
    { href: "/calculator/health-insurance", label: "건강보험료 계산기" },
  ],
  official: { href: "https://www.bokjiro.go.kr", label: "복지로에서 모의계산·신청" },
};

export const CALC_GUIDES: Record<string, CalcGuide> = {
  unemployment,
  "parental-leave": parentalLeave,
  "health-insurance": healthInsurance,
  severance,
  apartment,
  welfare,
};

export function calcGuide(slug: string): CalcGuide {
  const g = CALC_GUIDES[slug];
  if (!g) throw new Error(`계산기 해설 없음: ${slug}`);
  return g;
}
