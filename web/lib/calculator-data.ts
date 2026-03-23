/**
 * 자격 진단기 기준 데이터
 * ──────────────────────────────────────────────
 * 매년 1월 보건복지부 고시 후 업데이트 필요
 *   - baseMonthlyIncome: 기준 중위소득 (보건복지부 고시)
 *   - healthInsuranceWorkerRate: 건강보험료율 (국민건강보험공단 고시)
 *   - PROGRAMS: 지원사업 목록 (조건 변경 시 수정)
 */

export const YEAR = 2025;

// ── 기준 중위소득 (월, 원) ─────────────────────────────────
// 출처: 보건복지부 2025년 기준 중위소득 고시
export const BASE_MONTHLY_INCOME: Record<number, number> = {
  1: 2_392_013,
  2: 3_932_658,
  3: 5_025_353,
  4: 6_097_773,
  5: 7_108_192,
  6: 8_064_805,
  7: 9_004_478,
};

// ── 건강보험료율 (직장가입자 근로자 부담분) ────────────────
// 건강보험료: 보수월액 × 3.545%
// 장기요양보험료: 건강보험료 × 12.95%
export const HEALTH_INSURANCE_WORKER_RATE = 0.03545;
export const LONG_TERM_CARE_RATE = 0.1295; // 건강보험료 대비

// ── 지원사업 유형 ─────────────────────────────────────────
export type AgeGroup = "youth" | "middle" | "senior" | "all";
export type SpecialCondition =
  | "noHome"       // 무주택
  | "pregnant"     // 임신·출산
  | "singleParent" // 한부모
  | "disabled"     // 장애
  | "newlywed"     // 신혼부부 (7년 이내)
  | "student"      // 대학(원)생
  | "worker"       // 근로자 (소득 있음)
  | "startup";     // 창업 준비/예정

export type ProgramCategory = "출산" | "육아" | "청년" | "주거" | "창업" | "기타복지";

export interface CalcProgram {
  id: string;
  name: string;
  category: ProgramCategory;
  amount: string;           // 지원 금액 또는 혜택 요약
  description: string;      // 한 줄 설명
  maxIncomeRatio: number | null; // null = 소득 무관
  minIncomeRatio?: number;
  ageGroups?: AgeGroup[];   // 미지정 = 전 연령
  requiredConditions?: SpecialCondition[];  // 필수 조건 (AND)
  optionalConditions?: SpecialCondition[];  // 해당 시 가산 (OR)
  applyUrl: string;         // 신청/안내 URL
  note?: string;            // 추가 안내 (예외 조건 등)
}

// ── 지원사업 목록 ─────────────────────────────────────────
// maxIncomeRatio: 기준 중위소득 대비 % (해당 % 이하면 해당)
export const PROGRAMS: CalcProgram[] = [

  // ── 기초생활보장 ─────────────────────────────────────────
  {
    id: "livelihood",
    name: "기초생활수급 — 생계급여",
    category: "기타복지",
    amount: "가구별 선정기준액 지급",
    description: "최저 생활 보장을 위해 생계비를 현금으로 지원합니다.",
    maxIncomeRatio: 32,
    applyUrl: "https://www.bokjiro.go.kr",
  },
  {
    id: "medical",
    name: "기초생활수급 — 의료급여",
    category: "기타복지",
    amount: "의료비 전액·90% 지원",
    description: "근로 능력에 따라 1·2종으로 나뉘며 의료비를 지원합니다.",
    maxIncomeRatio: 40,
    applyUrl: "https://www.bokjiro.go.kr",
  },
  {
    id: "housing-basic",
    name: "기초생활수급 — 주거급여",
    category: "주거",
    amount: "임차료 최대 월 341,000원 (1인·서울 기준)",
    description: "임차료 또는 주택 수선비를 지원합니다.",
    maxIncomeRatio: 48,
    applyUrl: "https://www.myhome.go.kr",
  },
  {
    id: "education",
    name: "기초생활수급 — 교육급여",
    category: "기타복지",
    amount: "초등 461,000원 · 중등 654,000원 · 고등 727,000원 (연)",
    description: "입학금, 수업료, 교과서비 등 교육비를 지원합니다.",
    maxIncomeRatio: 50,
    requiredConditions: ["student"],
    applyUrl: "https://www.bokjiro.go.kr",
  },

  // ── 청년 ─────────────────────────────────────────────────
  {
    id: "youth-dooryak",
    name: "청년도약계좌",
    category: "청년",
    amount: "월 최대 24,000원 정부 기여금 + 비과세",
    description: "5년 납입 시 최대 5,000만원 목돈 마련을 지원합니다.",
    maxIncomeRatio: 180,
    ageGroups: ["youth"],
    requiredConditions: ["worker"],
    applyUrl: "https://www.kinfa.or.kr",
    note: "개인 소득 7,500만원 이하 조건 병행",
  },
  {
    id: "youth-saving",
    name: "청년 내일저축계좌",
    category: "청년",
    amount: "본인 납입금 10만원 → 정부 지원 10~30만원 매칭",
    description: "3년간 최대 1,440만원 목돈 마련 지원.",
    maxIncomeRatio: 100,
    ageGroups: ["youth"],
    requiredConditions: ["worker"],
    applyUrl: "https://www.bokjiro.go.kr",
  },
  {
    id: "youth-rent",
    name: "청년 월세 한시 특별지원",
    category: "주거",
    amount: "월 최대 20만원 (12개월)",
    description: "독립 거주 청년의 월세 부담을 경감합니다.",
    maxIncomeRatio: 60,
    ageGroups: ["youth"],
    requiredConditions: ["noHome"],
    applyUrl: "https://www.bokjiro.go.kr",
    note: "부모 가구 소득도 중위 100% 이하 조건",
  },
  {
    id: "youth-jeonse",
    name: "청년 전세임대주택",
    category: "주거",
    amount: "시중 전세가의 50% 수준 임대",
    description: "LH가 기존 주택을 전세 계약 후 저렴하게 재임대합니다.",
    maxIncomeRatio: 100,
    ageGroups: ["youth"],
    requiredConditions: ["noHome"],
    applyUrl: "https://apply.lh.or.kr",
  },
  {
    id: "youth-purchase",
    name: "청년 매입임대주택",
    category: "주거",
    amount: "시중 임대료의 30~50% 수준",
    description: "LH가 매입한 기존 주택을 청년에게 저렴하게 임대합니다.",
    maxIncomeRatio: 100,
    ageGroups: ["youth"],
    requiredConditions: ["noHome"],
    applyUrl: "https://apply.lh.or.kr",
  },
  {
    id: "happy-housing",
    name: "행복주택",
    category: "주거",
    amount: "시세 60~80% 임대료",
    description: "청년·신혼부부 등을 위한 공공임대주택.",
    maxIncomeRatio: 100,
    ageGroups: ["youth", "middle"],
    requiredConditions: ["noHome"],
    applyUrl: "https://apply.lh.or.kr",
  },

  // ── 출산·육아 ─────────────────────────────────────────────
  {
    id: "first-meet",
    name: "첫만남이용권",
    category: "출산",
    amount: "첫째 200만원 / 둘째 이상 300만원 (바우처)",
    description: "출산 가구에 지급되는 바우처로 육아용품 구매에 사용할 수 있습니다.",
    maxIncomeRatio: null, // 소득 무관
    requiredConditions: ["pregnant"],
    applyUrl: "https://www.gov.kr",
  },
  {
    id: "parent-pay",
    name: "부모급여",
    category: "육아",
    amount: "0세 100만원 / 1세 50만원 (월)",
    description: "만 0~1세 아동 양육 가정에 현금을 지급합니다.",
    maxIncomeRatio: null,
    requiredConditions: ["pregnant"],
    applyUrl: "https://www.gov.kr",
  },
  {
    id: "child-allowance",
    name: "아동수당",
    category: "육아",
    amount: "월 10만원",
    description: "만 8세 미만 아동에게 매월 지급합니다.",
    maxIncomeRatio: null,
    requiredConditions: ["pregnant"],
    applyUrl: "https://www.gov.kr",
  },
  {
    id: "pregnancy-support",
    name: "임신·출산 의료비 지원 (국민행복카드)",
    category: "출산",
    amount: "단태아 100만원 / 다태아 140만원 (바우처)",
    description: "임신·출산 의료비를 바우처로 지원합니다.",
    maxIncomeRatio: null,
    requiredConditions: ["pregnant"],
    applyUrl: "https://www.nhis.or.kr",
  },
  {
    id: "childcare",
    name: "보육료 지원 (어린이집)",
    category: "육아",
    amount: "종일반 최대 월 540,000원",
    description: "어린이집 이용 아동의 보육료를 지원합니다.",
    maxIncomeRatio: null,
    requiredConditions: ["pregnant"],
    applyUrl: "https://www.bokjiro.go.kr",
  },

  // ── 주거 ─────────────────────────────────────────────────
  {
    id: "newlywed-jeonse",
    name: "신혼부부 전세임대주택",
    category: "주거",
    amount: "시중 전세가의 30~50% 수준",
    description: "신혼부부가 원하는 주택을 LH가 전세 계약 후 재임대합니다.",
    maxIncomeRatio: 100,
    requiredConditions: ["newlywed", "noHome"],
    applyUrl: "https://apply.lh.or.kr",
  },
  {
    id: "newborn-loan",
    name: "신생아 특례 구입·전세자금 대출",
    category: "주거",
    amount: "구입 최대 5억 / 전세 최대 3억 (저금리)",
    description: "2년 내 출산 가구에 저금리 주택 자금을 대출합니다.",
    maxIncomeRatio: 130,
    requiredConditions: ["pregnant", "noHome"],
    applyUrl: "https://nhuf.molit.go.kr",
  },

  // ── 한부모 ────────────────────────────────────────────────
  {
    id: "single-parent",
    name: "한부모가족 아동양육비",
    category: "기타복지",
    amount: "자녀 1인당 월 21만원",
    description: "한부모가족 자녀 양육비를 지원합니다.",
    maxIncomeRatio: 63,
    requiredConditions: ["singleParent"],
    applyUrl: "https://www.bokjiro.go.kr",
  },

  // ── 장학금 ────────────────────────────────────────────────
  {
    id: "national-scholarship",
    name: "국가장학금 1유형",
    category: "기타복지",
    amount: "연 최대 520만원",
    description: "소득 구간에 따라 대학 등록금을 지원합니다.",
    maxIncomeRatio: 100,
    ageGroups: ["youth"],
    requiredConditions: ["student"],
    applyUrl: "https://www.kosaf.go.kr",
  },

  // ── 긴급복지 ──────────────────────────────────────────────
  {
    id: "emergency",
    name: "긴급복지지원",
    category: "기타복지",
    amount: "생계 월 최대 1,625,500원 등 즉시 지원",
    description: "갑작스러운 위기 상황 발생 시 신속 지원합니다.",
    maxIncomeRatio: 75,
    applyUrl: "https://www.bokjiro.go.kr",
    note: "재산 기준 병행 (대도시 2.41억 이하 등)",
  },

  // ── 근로·자녀 장려금 ─────────────────────────────────────
  {
    id: "work-grant",
    name: "근로장려금 (EITC)",
    category: "기타복지",
    amount: "단독 최대 165만원 / 홑벌이 285만원 / 맞벌이 330만원",
    description: "저소득 근로자 가구에 세금 환급 형태로 지원합니다.",
    maxIncomeRatio: null,
    requiredConditions: ["worker"],
    applyUrl: "https://www.hometax.go.kr",
    note: "총소득 기준: 단독 2,200만원 / 홑벌이 3,200만원 / 맞벌이 3,800만원 미만",
  },
  {
    id: "child-grant",
    name: "자녀장려금",
    category: "육아",
    amount: "자녀 1인당 최대 100만원",
    description: "저소득 가구 자녀 양육을 위해 세금 환급 형태로 지원합니다.",
    maxIncomeRatio: null,
    requiredConditions: ["pregnant"],
    applyUrl: "https://www.hometax.go.kr",
    note: "부부합산 총소득 4,000만원 미만",
  },

  // ── 창업 ──────────────────────────────────────────────────
  {
    id: "youth-startup",
    name: "청년창업사관학교",
    category: "창업",
    amount: "최대 1억원 창업자금 + 교육·멘토링",
    description: "만 39세 이하 청년 창업자에게 자금·공간·교육을 지원합니다.",
    maxIncomeRatio: null,
    ageGroups: ["youth"],
    requiredConditions: ["startup"],
    applyUrl: "https://start.kosmes.or.kr",
  },
];
