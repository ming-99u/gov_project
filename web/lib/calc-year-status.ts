/**
 * 계산기별 '2027년 기준 확인 상태' — 공식 발표로 확인한 값과 아직 발표 전이라 지난 해 값을 쓰는 값을 나눠 보여 준다.
 *
 * 왜: 1월에 "2027 ○○ 계산기"로 찾아온 사람이 숫자를 믿고 움직인다. 확정 안 된 값을 추측으로 넣지 않고,
 * 무엇이 확정이고 무엇이 아직인지를 화면(components/CalcGuide.tsx)에 그대로 적는다 (2026-12-20).
 * 새 값이 고시되면 lib/calc-rules.ts 의 수치를 고치고 여기 pending 에서 confirmed 로 옮긴다.
 */

export interface YearStatusItem {
  /** 무엇 — "최저임금" */
  item: string;
  /** 계산에 쓰는 값 — "시간당 10,700원" */
  value: string;
  /** 어디서 확인했나 / 왜 아직인가 */
  note: string;
}

export interface CalcYearStatus {
  year: number;
  /** 공식 발표로 확인해 반영한 값 */
  confirmed: YearStatusItem[];
  /** 아직 발표 전이라 지난 해 값을 그대로 쓰는 값 */
  pending: YearStatusItem[];
  /** 결과를 볼 때 알아 둘 점 (추정·가정) */
  caution?: string;
}

/** 확인일 — 이 날 공식 발표를 다시 찾아봤다 */
export const YEAR_STATUS_CHECKED_AT = "2026-12-20";

const minWage: YearStatusItem = {
  item: "최저임금",
  value: "시간당 10,700원",
  note: "최저임금위원회 의결(2026.7.14), 고용노동부 고시(2026.8.5)",
};
const health: YearStatusItem = {
  item: "건강보험료율",
  value: "7.19% (동결)",
  note: "건강보험정책심의위원회(2026.9.8), 보건복지부",
};
const longTerm: YearStatusItem = {
  item: "장기요양보험료율",
  value: "건강보험료의 13.90% (소득 대비 0.9994%)",
  note: "장기요양위원회(2026.10.30), 보건복지부",
};
const pension: YearStatusItem = {
  item: "국민연금 보험료율",
  value: "10% (본인 5%)",
  note: "국민연금법 개정(2025년) — 2026년 9.5%에서 해마다 0.5%p",
};
const employ: YearStatusItem = {
  item: "고용보험 근로자 부담",
  value: "0.9% (2026년 값)",
  note: "1.8%→2.0% 인상(근로자 1.0%)은 2026년 9월 정부안이고 아직 확정 전",
};
const median: YearStatusItem = {
  item: "기준 중위소득",
  value: "4인 월 6,929,885원",
  note: "중앙생활보장위원회 의결(2026.7.28), 보건복지부",
};

export const CALC_YEAR_STATUS: Record<string, CalcYearStatus> = {
  unemployment: {
    year: 2027,
    confirmed: [minWage, { item: "하루 하한액(8시간)", value: "68,480원", note: "최저임금 × 80% × 8시간 (고용보험법 제46조)" }],
    pending: [
      { item: "하루 상한액", value: "68,100원 (2026년 값)", note: "2027년 상한액을 바꾸는 시행령이 아직 없어요. 하한액이 더 커서 8시간 근무자는 하한액을 받아요" },
      { item: "주 6일 지급·지급 방식 개편", value: "넣지 않음", note: "2026년 9월 정부안 — 법 개정 전" },
    ],
  },
  "parental-leave": {
    year: 2027,
    confirmed: [],
    pending: [{ item: "월 상한·하한", value: "1~3개월 250만 원 등 (2026년 값)", note: "2027년에 바뀐 고시를 찾지 못해 2025년 시행 기준 그대로예요" }],
  },
  "health-insurance": {
    year: 2027,
    confirmed: [health, longTerm, pension, { item: "국민연금 기준소득월액", value: "41만~659만 원", note: "보건복지부 고시(2026.7~2027.6) — 2027년 7월에 다시 정해져요" }],
    pending: [employ],
  },
  severance: {
    year: 2027,
    confirmed: [{ item: "퇴직소득세 공제·세율", value: "2023년 이후 퇴직분 기준", note: "소득세법 제48조·제55조 — 2026년 세제개편에서 바뀌지 않았어요" }],
    pending: [],
  },
  welfare: {
    year: 2027,
    confirmed: [median, { item: "급여 선정기준", value: "생계 32·의료 40·주거 48·교육 50%", note: "2026년과 같음" }, longTerm],
    pending: [],
  },
  "earned-income": {
    year: 2027,
    confirmed: [{ item: "2027년 신청(2026년 귀속) 기준", value: "단독 2,200만·홑벌이 3,200만·맞벌이 4,400만 원 미만", note: "조세특례제한법 — 2025년 귀속분과 같음" }],
    pending: [{ item: "최대 360만 원 개편", value: "넣지 않음", note: "2026년 세제개편안 — 2027년 소득(2028년 신청)부터, 국회 확정 전" }],
  },
  "basic-pension": {
    year: 2027,
    confirmed: [],
    pending: [
      { item: "기준연금액", value: "349,700원 (2026년 값)", note: "2027년 금액(물가 반영)은 보건복지부가 1월에 고시해요" },
      { item: "선정기준액", value: "단독 247만·부부 395만 2천 원 (2026년 값)", note: "2027년 선정기준액 고시 전" },
    ],
  },
  "jeonse-loan": {
    year: 2027,
    confirmed: [],
    pending: [{ item: "상품별 금리", value: "2026년 10월 고시 변동금리", note: "금리는 수시로 바뀌어요 — 신청일 금리는 주택도시기금에서 확인" }],
  },
};

export const NEW_CALC_YEAR_STATUS: Record<string, CalcYearStatus> = {
  salary: {
    year: 2027,
    confirmed: [health, longTerm, pension, { item: "소득세 계산", value: "근로소득공제·기본세율·근로소득세액공제", note: "소득세법 — 2026년과 같음" }],
    pending: [employ],
  },
  "weekly-holiday-pay": {
    year: 2027,
    confirmed: [minWage, { item: "주휴수당 조건", value: "1주 소정근로시간 15시간 이상", note: "근로기준법 제55조·제18조③" }],
    pending: [],
  },
  "year-end-tax": {
    year: 2027,
    confirmed: [
      { item: "카드 공제 한도", value: "300만 원 + 자녀 1명 50만·2명 이상 100만 원 (총급여 7,000만 원 이하)", note: "국세청 2026년 귀속 연말정산 안내(2026.12.16)" },
      { item: "자녀세액공제", value: "1명 25만·2명 55만 원, 3명부터 1명당 40만 원 더", note: "소득세법 제59조의2" },
    ],
    pending: [],
  },
};
Object.assign(CALC_YEAR_STATUS, NEW_CALC_YEAR_STATUS);

export function calcYearStatus(slug: string): CalcYearStatus | null {
  return CALC_YEAR_STATUS[slug] ?? null;
}
