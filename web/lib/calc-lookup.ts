/**
 * 계산기 기준표 — 계산기 화면 아래에 **서버가 그리는 표**(JS 없이도 읽힌다).
 *
 * 왜: ChatGPT·Claude·Perplexity 같은 AI 검색 에이전트는 자바스크립트를 실행하지 않고 받은 HTML 만 읽는다.
 * 계산 결과는 입력에 따라 달라지지만, 법정 기준표(수급일수·보험료율·가구별 최대 지급액 등)는 고정이라
 * 표로 먼저 보여 주면 에이전트가 값을 그대로 인용하고, 사람도 계산 없이 확인할 수 있다.
 *
 * 값은 계산기와 같은 규칙(lib/calc-rules.ts, DB calc_rule 덮어쓰기 반영)에서 만든다 — 두 곳이 어긋나지 않는다.
 * 표의 숫자는 화면 표기(원·%·점)로 미리 문자열로 만든다.
 */
import {
  LEAVE_MAX_MONTHS,
  RULES_YEAR,
  calcParentalLeave,
  serviceYearsDeduction,
  unemploymentLower,
  welfareBaseIncome,
  type BasicPensionRules,
  type CalcRuleSlug,
  type CalcRules,
  type EarnedIncomeRules,
  type InsuranceRules,
  type JeonseRules,
  type ParentalLeaveRules,
  type UnemploymentRules,
  type WelfareRules,
} from "./calc-rules";
import { calcPartTime, earnedIncomeDeduction } from "./calc-pay";
import { dependentPoint, noHomePoint, savingPoint } from "./apartment-score";

export interface LookupTable {
  title: string;
  head: string[];
  rows: string[][];
  note?: string;
}

export interface CalcLookup {
  heading: string;
  intro: string;
  tables: LookupTable[];
}

const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
const man = (n: number) => `${(Math.round(n / 10_000)).toLocaleString("ko-KR")}만 원`;
const eok = (n: number) => (n >= 100_000_000 ? `${Math.round((n / 100_000_000) * 10) / 10}억 원` : man(n));
/** 비율 → "60%"·"3.595%" — 소수점이 있을 때만 꼬리 0 을 지운다 ("60" 을 "6" 으로 깎지 않게) */
const pct = (r: number, digits = 2) => {
  let text = (r * 100).toFixed(digits);
  if (text.includes(".")) text = text.replace(/0+$/, "").replace(/\.$/, "");
  return `${text}%`;
};

const HOUSEHOLD_LABEL: Record<string, string> = {
  single: "단독가구",
  singleEarner: "홑벌이가구",
  dual: "맞벌이가구",
};

function unemployment(rules: UnemploymentRules): CalcLookup {
  return {
    heading: `${rules.year}년 실업급여 기준표`,
    intro: "수급일수와 금액 상·하한을 표로 정리했습니다. 내 예상 금액은 위 계산기에 월급과 가입 기간을 넣어 확인하세요.",
    tables: [
      {
        title: "피보험기간별 수급일수",
        head: ["피보험기간", "50세 미만", "50세 이상·장애인"],
        rows: rules.benefitDays.map(([limit, under, over], i) => {
          const prev = i === 0 ? "6개월" : `${rules.benefitDays[i - 1][0]}년`;
          const label = limit === null ? `${prev} 이상` : `${prev}~${limit}년 미만`;
          return [label, `${under}일`, `${over}일`];
        }),
        note: "이직 전 18개월 중 피보험기간 180일(약 6개월) 이상이어야 합니다.",
      },
      {
        title: "구직급여 금액 기준",
        head: ["항목", "기준"],
        rows: [
          ["최저시급", `${won(rules.minWageHourly)} (시간당)`],
          ["구직급여 일액 상한", `${won(rules.dailyUpper)} (하루)`],
          ["지급률", `평균임금의 ${pct(rules.rate, 0)}`],
          ["하한", `최저임금의 ${pct(rules.lowerRate, 0)} × 1일 소정근로시간`],
          ["하한액 (8시간 기준)", `${won(unemploymentLower(8, rules.minWageHourly, rules.lowerRate))} (하루)`],
        ],
        note:
          unemploymentLower(8, rules.minWageHourly, rules.lowerRate) >= rules.dailyUpper
            ? "하한액이 상한액보다 크면 하한액을 줍니다(고용보험법 제46조). 그래서 하루 8시간 근무했다면 평균임금과 상관없이 하한액을 받습니다."
            : undefined,
      },
    ],
  };
}

function parentalLeave(rules: ParentalLeaveRules): CalcLookup {
  const sample = calcParentalLeave(3_000_000, LEAVE_MAX_MONTHS, false, rules);
  return {
    heading: `${rules.year}년 육아휴직 급여 기준표`,
    intro: "지급률과 월 상·하한을 표로 정리했습니다. 통상임금 300만 원을 예로 들면 첫 달 급여는 아래 표와 같습니다.",
    tables: [
      {
        title: "일반 육아휴직 (1~12개월)",
        head: ["구간", "지급률", "월 상한", "월 하한"],
        rows: rules.standard.map((s) => [s.period, `통상임금의 ${pct(s.rate, 0)}`, won(s.upper), won(s.lower)]),
        note: "부모가 각각 3개월 이상 쓰면 18개월까지 늘릴 수 있습니다.",
      },
      {
        title: "6+6 부모육아휴직제 (부모 모두 첫 6개월)",
        head: ["개월", "월 상한", "월 하한"],
        rows: rules.both.map((s, i) => [`${i + 1}개월`, won(s.upper), won(s.lower)]),
        note: `7개월째부터는 일반 기준이 적용됩니다 (통상임금 300만 원 · 12개월 합계 ${won(sample.total)}).`,
      },
    ],
  };
}

function healthInsurance(rules: InsuranceRules): CalcLookup {
  const healthWorker = rules.health / 2;
  const longTermTotal = rules.health * rules.longTermOfHealth;
  return {
    heading: `${rules.year}년 4대 보험료 요율표`,
    intro: "직장가입자가 월 보수에서 내는 요율을 표로 정리했습니다. 실제 고지액은 보수월액과 가입 유형에 따라 달라집니다.",
    tables: [
      {
        title: "보험별 요율 (직장가입자)",
        head: ["보험", "노사 합산", "근로자 부담"],
        rows: [
          ["건강보험", pct(rules.health), pct(healthWorker, 3)],
          [
            "장기요양보험",
            `건강보험료의 ${pct(rules.longTermOfHealth)} (소득 대비 ${pct(longTermTotal, 3)})`,
            `건강보험료의 ${pct(rules.longTermOfHealth)}의 절반`,
          ],
          ["고용보험 (실업급여분)", pct(rules.employWorker * 2, 1), pct(rules.employWorker, 1)],
          ["국민연금", pct(rules.pension, 1), pct(rules.pension / 2, 1)],
        ],
        note: `국민연금은 기준소득월액 ${won(rules.pensionFloor)}~${won(rules.pensionCap)} 사이의 보수로 계산합니다.`,
      },
    ],
  };
}

function earnedIncome(rules: EarnedIncomeRules): CalcLookup {
  const types: (keyof typeof rules.incomeCap)[] = ["single", "singleEarner", "dual"];
  return {
    heading: "근로장려금 산정 기준표 (2026년 귀속 · 2027년 신청분)",
    intro: "가구유형별 총소득 기준과 최대 지급액을 표로 정리했습니다. 소득이 점증·평탄·점감 구간 중 어디에 있느냐로 금액이 달라집니다.",
    tables: [
      {
        title: "가구유형별 기준",
        head: ["가구유형", "총소득 기준 (미만)", "최대 지급액", "점증 구간 끝", "평탄 구간 끝"],
        rows: types.map((t) => [
          HOUSEHOLD_LABEL[t] ?? t,
          man(rules.incomeCap[t]),
          won(rules.maxAmount[t]),
          man(rules.riseEnd[t]),
          man(rules.flatEnd[t]),
        ]),
        note: `가구원 재산이 ${man(rules.assetCap)} 이상이면 대상이 아니고, ${man(rules.assetCutStart)} 이상이면 산정액의 ${pct(rules.assetCutRate, 0)}만 지급합니다. 기한 후 신청은 ${pct(rules.lateRate, 0)}만 받습니다.`,
      },
    ],
  };
}

function basicPension(rules: BasicPensionRules): CalcLookup {
  return {
    heading: `${rules.year}년 기초연금 기준표`,
    intro: `선정기준액(소득인정액 상한)과 기준연금액을 표로 정리했습니다. 소득인정액이 선정기준액보다 낮아야 받을 수 있습니다.${rules.amountYear < rules.year ? ` 금액은 ${rules.amountYear}년 고시 기준입니다(${rules.year}년 금액은 고시 전).` : ""}`,
    tables: [
      {
        title: "가구유형별 금액",
        head: ["가구유형", "선정기준액 (월)", "1인 기준연금액", "가구 월 합계 상한"],
        rows: [
          [
            "단독가구",
            won(rules.selectSingle),
            won(rules.baseAmount),
            won(rules.baseAmount),
          ],
          [
            "부부가구",
            won(rules.selectCouple),
            won(rules.baseAmount * rules.coupleRate),
            won(rules.baseAmount * rules.coupleRate * 2),
          ],
        ],
        note: "부부가구는 각자 20% 감액된 금액을 받습니다.",
      },
      {
        title: "소득인정액 계산에 쓰는 값",
        head: ["항목", "기준"],
        rows: [
          ["근로소득 공제", `월 ${man(rules.workDeduction)} (초과분의 ${pct(rules.workRate, 0)}만 반영)`],
          ["금융재산 공제", man(rules.financialDeduction)],
          ["재산의 소득환산율", `연 ${pct(rules.conversionRate, 0)} ÷ 12개월`],
          ["기본재산액", `수도권 ${eok(rules.baseProperty.metro)} · 도시 ${eok(rules.baseProperty.city)} · 농어촌 ${eok(rules.baseProperty.rural)}`],
          ["소득역전방지 감액 하한", `단독 기준연금액의 ${pct(rules.antiInversionSingle, 0)} · 부부 합계의 ${pct(rules.antiInversionCouple, 0)}`],
        ],
      },
    ],
  };
}

function jeonseLoan(rules: JeonseRules): CalcLookup {
  const products: ("general" | "youth" | "newlywed" | "newborn")[] = ["general", "youth", "newlywed", "newborn"];
  const bound = (upTo: number | null) => (upTo === null ? "제한 없음" : man(upTo));
  const allBounds = Array.from(
    new Set(products.flatMap((p) => rules.incomeBrackets[p].map((b) => b.upTo)))
  ).sort((a, b) => (a === null ? 1 : b === null ? -1 : a - b));
  return {
    heading: `${rules.year}년 전세자금대출 기준표`,
    intro: "상품별 조건과 소득 구간별 기본금리를 표로 정리했습니다. 금리는 2026년 10월 고시 변동금리이며, 실제 적용 금리는 보증금 구간과 지역, 신청일에 따라 달라집니다.",
    tables: [
      {
        title: "상품별 한도·조건",
        head: ["상품", "연소득 기준", "한도 (수도권 / 지방)", "보증금 상한 (수도권 / 지방)", "LTV"],
        rows: products.map((id) => {
          const p = rules.products[id];
          return [
            p.name,
            man(p.incomeCap),
            `${man(p.limit.capital)} / ${man(p.limit.local)}`,
            `${eok(p.depositCap.capital)} / ${eok(p.depositCap.local)}`,
            pct(p.ltv, 0),
          ];
        }),
        note: "신혼부부·2자녀 이상은 일반 버팀목의 소득·한도가 완화됩니다(신혼 7,500만 원·수도권 2.5억 원).",
      },
      {
        title: "소득 구간별 기본금리 (연)",
        head: ["부부합산 연소득", "일반", "청년", "신혼부부", "신생아 특례"],
        rows: allBounds.map((upTo) => [
          bound(upTo),
          ...products.map((id) => {
            const bracket =
              rules.incomeBrackets[id].find((b) => b.upTo === null || (upTo !== null && upTo <= b.upTo)) ??
              rules.incomeBrackets[id][rules.incomeBrackets[id].length - 1];
            return `${bracket.base.toFixed(2)}%`;
          }),
        ]),
        note: "보증금이 5,000만·1억·1억 5,000만 원 구간을 넘을 때마다 0.1%p씩 올라가고, 지방 주택은 0.2%p 낮습니다.",
      },
    ],
  };
}

function severance(): CalcLookup {
  const brackets: [string, string, string][] = [
    ["1,400만 원 이하", "6%", "0원"],
    ["5,000만 원 이하", "15%", "126만 원"],
    ["8,800만 원 이하", "24%", "576만 원"],
    ["1억 5,000만 원 이하", "35%", "1,544만 원"],
    ["3억 원 이하", "38%", "1,994만 원"],
    ["5억 원 이하", "40%", "2,594만 원"],
    ["10억 원 이하", "42%", "3,594만 원"],
    ["10억 원 초과", "45%", "6,594만 원"],
  ];
  return {
    heading: `${RULES_YEAR}년 퇴직금·퇴직소득세 기준표`,
    intro: "퇴직금은 평균임금 × 30일 × 재직일수 ÷ 365로 계산합니다. 퇴직소득세는 근속연수공제와 환산급여공제를 거친 뒤 아래 세율을 씁니다.",
    tables: [
      {
        title: "근속연수공제",
        head: ["근속연수", "공제액"],
        rows: [1, 3, 5, 10, 15, 20, 25].map((y) => [`${y}년`, won(serviceYearsDeduction(y))]),
        note: "5년 이하 연 100만 원, 6~10년 500만 원 + 초과 연수 × 200만 원, 11~20년 1,500만 원 + 초과 연수 × 250만 원, 20년 초과 4,000만 원 + 초과 연수 × 300만 원 (2023년 이후 퇴직분). 근속연수는 1년 미만을 올림합니다.",
      },
      {
        title: "종합소득세 기본세율 (퇴직소득에도 적용)",
        head: ["과세표준", "세율", "누진공제"],
        rows: brackets.map(([base, rate, ded]) => [base, rate, ded]),
        note: "지방소득세 10%를 더해 실제 퇴직소득세가 됩니다.",
      },
    ],
  };
}

function welfare(rules: WelfareRules): CalcLookup {
  const sizes = [1, 2, 3, 4, 5, 6, 7];
  const threshold = (p: number) => `기준 중위소득의 ${p}%`;
  return {
    heading: `${rules.year}년 기준 중위소득·급여 선정기준표`,
    intro: `${rules.year}년 기준 중위소득과 기초생활보장 급여별 선정기준을 표로 정리했습니다. 내 소득이 기준 중위소득의 몇 %인지 위 진단에서 확인하세요.`,
    tables: [
      {
        title: "가구원수별 기준 중위소득과 급여 기준",
        head: ["가구원수", "기준 중위소득 100% (월)", "생계급여", "의료급여", "주거급여", "교육급여"],
        rows: sizes.map((n) => {
          const base = welfareBaseIncome(rules, n);
          const at = (p: number) => won((base * p) / 100);
          return [
            `${n}인`,
            won(base),
            `${at(rules.benefitThresholds.생계급여)} (${threshold(rules.benefitThresholds.생계급여)})`,
            `${at(rules.benefitThresholds.의료급여)} (${threshold(rules.benefitThresholds.의료급여)})`,
            `${at(rules.benefitThresholds.주거급여)} (${threshold(rules.benefitThresholds.주거급여)})`,
            `${at(rules.benefitThresholds.교육급여)} (${threshold(rules.benefitThresholds.교육급여)})`,
          ];
        }),
        note: `8인 이상은 7인 기준금액에 1인당 ${won(rules.householdIncrement)}씩 더합니다.`,
      },
    ],
  };
}

function apartment(): CalcLookup {
  const noHomeExamples = [0, 1, 3, 5, 10, 15];
  return {
    heading: "청약 가점 배점표 (84점 만점)",
    intro: "무주택 기간·부양가족 수·청약통장 가입기간 세 항목으로 가점을 매깁니다. 아래 표는 항목별 배점 기준입니다.",
    tables: [
      {
        title: "항목별 배점",
        head: ["항목", "배점 기준", "최대"],
        rows: [
          [
            "무주택 기간",
            noHomeExamples
              .map((y) => (y === 0 ? "1년 미만 2점" : `${y}년 ${noHomePoint(y, false)}점`))
              .join(" · ") + " · 15년 이상 32점",
            "32점",
          ],
          [
            "부양가족 수",
            `본인 포함 1명 ${dependentPoint(0)}점 · 1명마다 5점 (6명 이상 ${dependentPoint(5)}점)`,
            "35점",
          ],
          [
            "청약통장 가입기간",
            `6개월 미만 ${savingPoint(0)}점 · 1년 미만 ${savingPoint(0.6)}점 · 1년 ${savingPoint(1)}점 · 1년마다 +1점 (15년 이상 17점)`,
            "17점",
          ],
        ],
        note: "만 30세 미만 미혼은 무주택 기간 점수가 0점입니다. 가점제 84점은 청약홈 안내를 기준으로 합니다.",
      },
    ],
  };
}

function salary(rules: InsuranceRules): CalcLookup {
  return {
    heading: `${rules.year}년 월급 공제 기준표`,
    intro: "연봉 실수령액 계산에 쓰는 4대 보험 근로자 부담률과 근로소득공제입니다. 소득세는 1년 치를 계산해 12로 나눈 예상값입니다.",
    tables: [
      {
        title: "4대 보험 근로자 부담",
        head: ["항목", "근로자 부담"],
        rows: [
          ["국민연금", `${pct(rules.pension / 2)} (기준소득월액 ${man(rules.pensionFloor)}~${man(rules.pensionCap)})`],
          ["건강보험", pct(rules.health / 2, 3)],
          ["장기요양보험", `건강보험료의 ${pct(rules.longTermOfHealth)}`],
          ["고용보험", pct(rules.employWorker, 1)],
        ],
        note: "보험료는 비과세 수당(식대 월 20만 원 등)을 뺀 월급에 매기고, 10원 미만은 버립니다.",
      },
      {
        title: "근로소득공제 (소득세법 제47조)",
        head: ["총급여", "공제액"],
        rows: [20_000_000, 30_000_000, 40_000_000, 50_000_000, 70_000_000, 100_000_000].map((n) => [eok(n), won(earnedIncomeDeduction(n))]),
        note: "공제 한도는 2,000만 원입니다.",
      },
    ],
  };
}

function weeklyHolidayPay(rules: UnemploymentRules): CalcLookup {
  const rows = [15, 20, 25, 30, 40].map((h) => {
    const r = calcPartTime({ hourly: rules.minWageHourly, weeklyHours: h }, rules.minWageHourly);
    return [`주 ${h}시간`, `${Math.round(r.holidayHours * 10) / 10}시간 · ${won(r.weeklyHoliday)}`, `${r.monthlyHours}시간 · ${won(r.monthlyGross)}`];
  });
  return {
    heading: `${rules.year}년 최저시급 기준 주휴수당·월급표`,
    intro: `${rules.year}년 최저시급 ${won(rules.minWageHourly)}으로 계산했습니다. 주 15시간 이상 일하면 주휴수당이 붙습니다.`,
    tables: [
      {
        title: "주 근무시간별 주휴수당·월급",
        head: ["1주 근무", "주휴시간·주휴수당(1주)", "한 달 유급시간·월급"],
        rows,
        note: "한 달 = 365 ÷ 7 ÷ 12 ≈ 4.345주. 주 40시간이면 월 209시간입니다(고용노동부 최저임금 월 환산 기준).",
      },
    ],
  };
}

function yearEndTax(): CalcLookup {
  return {
    heading: "2026년 귀속 연말정산 공제 기준표",
    intro: "2027년 1~2월 연말정산(2026년 소득)에 쓰는 주요 공제율과 한도입니다.",
    tables: [
      {
        title: "주요 공제",
        head: ["항목", "공제율", "한도"],
        rows: [
          ["신용카드", "총급여 25% 넘게 쓴 금액의 15%", "카드 공제 합계로 아래 한도"],
          ["체크카드·현금영수증", "30%", "카드 공제 합계로 아래 한도"],
          ["카드 공제 한도", "총급여 7,000만 원 이하 300만 원", "자녀 1명 350만·2명 이상 400만 원 (7,000만 원 초과 250만·275만·300만 원)"],
          ["연금저축·IRP", "총급여 5,500만 원 이하 15%, 초과 12%", "합계 900만 원 (연금저축 600만 원)"],
          ["월세", "총급여 5,500만 원 이하 17%, 8,000만 원 이하 15%", "연 1,000만 원"],
          ["보장성 보험료", "12%", "100만 원"],
          ["의료비", "총급여 3% 넘는 금액의 15%", "일반 700만 원 (본인·65세 이상·장애인은 한도 없음)"],
          ["교육비", "15%", "취학 전·초중고 1명당 300만, 대학생 900만 원"],
          ["자녀세액공제", "1명 25만, 2명 55만 원", "3명부터 1명당 40만 원 더"],
        ],
        note: "표준세액공제 13만 원은 보험료·의료비·교육비·월세 공제를 받지 않을 때 씁니다. 출처: 소득세법·조세특례제한법, 국세청 2026년 귀속 연말정산 안내.",
      },
    ],
  };
}

/** 계산기 slug → 기준표. 규칙 값은 계산기와 같은 객체를 넘긴다 (DB calc_rule 반영) */
export function buildCalcLookup(slug: string, rules: unknown): CalcLookup | null {
  switch (slug) {
    case "unemployment":
      return unemployment(rules as UnemploymentRules);
    case "parental-leave":
      return parentalLeave(rules as ParentalLeaveRules);
    case "health-insurance":
      return healthInsurance(rules as InsuranceRules);
    case "earned-income":
      return earnedIncome(rules as EarnedIncomeRules);
    case "basic-pension":
      return basicPension(rules as BasicPensionRules);
    case "jeonse-loan":
      return jeonseLoan(rules as JeonseRules);
    case "severance":
      return severance();
    case "welfare":
      return welfare(rules as WelfareRules);
    case "apartment":
      return apartment();
    case "salary":
      return salary(rules as InsuranceRules);
    case "weekly-holiday-pay":
      return weeklyHolidayPay(rules as UnemploymentRules);
    case "year-end-tax":
      return yearEndTax();
    default:
      return null;
  }
}

export type { CalcRuleSlug, CalcRules };
