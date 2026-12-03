/**
 * 지역별로 같은 제도를 나란히 보는 비교 허브 (/compare/regional/[hub]).
 *
 * 2026-12-04 수집에서 참전유공자 사망위로금이 7개 지역, 지자체 장학금이 4건, 출산·첫돌 축하금이 여러 곳 올라왔다.
 * 같은 제도를 지역마다 따로 발행하면 글이 얇아지고, "다른 지역은 얼마인가"를 묻는 사람에게 답이 안 된다.
 * 그래서 지역을 한 표에 모으는 허브를 두고, 개별 글 하단에서 그 허브로 보낸다(`CompareHubLink`).
 *
 * 표의 줄은 DB(programs)에서 이름 낱말로 그때그때 찾는다 — 수집이 갱신되면 다음 배포부터 표도 따라간다.
 * 이 파일은 순수 데이터·문자열 판정만 한다(서버 컴포넌트가 읽고, 테스트가 그대로 부른다).
 */

export interface RegionalHub {
  /** /compare/regional/<slug> */
  slug: string;
  title: string;
  /** 목록 카드 한 줄 */
  short: string;
  description: string;
  keywords: string[];
  /** 개별 글 제목이 이 허브에 속하는지 — 글 하단 링크를 달 때 쓴다 */
  match: RegExp;
  /** 표의 금액 열 이름 */
  amountLabel: string;
  /** 이 허브가 답하는 질문 (요약 위에 한 줄) */
  question: string;
  color: string;
}

export const REGIONAL_HUBS: RegionalHub[] = [
  {
    slug: "veterans-memorial",
    title: "지역별 참전유공자 사망위로금",
    short: "같은 위로금도 지자체마다 금액이 달라요",
    description:
      "참전유공자 사망위로금을 지급하는 지자체를 한 표에 모았어요. 지역마다 지급액과 신청처가 다르니 우리 지역 기준을 확인하세요.",
    keywords: ["사망위로금", "참전유공자 위로금", "국가유공자 위로금"],
    // '명예수당'은 살아 계신 분에게 주는 다른 제도라 붙이지 않는다 — 위로금(사망) 글에만 링크한다
    match: /사망\s*위로금|(참전|국가)\s*유공자[^,]{0,20}위로금/,
    amountLabel: "지급액",
    question: "우리 지역은 사망위로금을 얼마 주나요?",
    color: "#45608F",
  },
  {
    slug: "regional-scholarship",
    title: "지역별 장학금·학자금 지원",
    short: "거주지·학교 소재지별 장학금을 한눈에",
    description:
      "지자체·재단이 주는 장학금과 학자금 지원을 지역별로 모았어요. 성적·소득 기준과 신청 시기가 지역마다 다릅니다.",
    keywords: ["장학금", "장학생", "학자금", "대학생 지원"],
    match: /장학금|장학생|학자금/,
    amountLabel: "지원액",
    question: "우리 지역 장학금은 얼마인가요?",
    color: "#B07B1E",
  },
  {
    slug: "regional-childbirth",
    title: "지역별 출산·첫돌 축하금",
    short: "출생 순서·거주 기간에 따라 금액이 달라요",
    description:
      "지자체 출산축하금·임신축하금·첫돌축하금을 지역별로 모았어요. 아이 순서와 거주 기간 조건을 함께 확인하세요.",
    keywords: ["출산축하금", "임신축하금", "첫돌축하금", "출산지원금", "출산장려금"],
    match: /출산축하금|임신축하금|첫돌축하금|출산장려금|출산지원금/,
    amountLabel: "지원액",
    question: "우리 지역 출산 축하금은 얼마인가요?",
    color: "#A64B6B",
  },
];

/** 글 제목으로 허브 찾기 — 없으면 null (개별 글에 링크를 달지 않는다) */
export function regionalHubFor(title?: string | null): RegionalHub | null {
  const text = (title ?? "").trim();
  if (!text) return null;
  return REGIONAL_HUBS.find((h) => h.match.test(text)) ?? null;
}

export function regionalHub(slug: string): RegionalHub | null {
  return REGIONAL_HUBS.find((h) => h.slug === slug) ?? null;
}

/**
 * 고단가·큰 금액이 걸린 비교·계산 동선 — 제도 비교 허브에서 함께 보여 준다.
 * (복지모아는 대출·보험료·장려금처럼 금액이 큰 계산기로 체류와 재방문을 만든다)
 */
export const HIGH_VALUE_GUIDES: { href: string; label: string; note: string }[] = [
  { href: "/calculator/jeonse-loan", label: "전세대출 한도·이자 계산기", note: "버팀목·신생아 특례·청년 버팀목 중 내 조건에 맞는 상품과 이자" },
  { href: "/calculator/earned-income", label: "근로·자녀장려금 계산기", note: "부부 합산 소득과 재산으로 실제 받는 금액" },
  { href: "/calculator/health-insurance", label: "건강보험료 계산기", note: "월 보수로 보험료와 지역가입자 전환 시 금액" },
  { href: "/calculator/severance", label: "퇴직금 계산기", note: "평균임금·상여·연차수당까지 넣은 실제 퇴직금" },
  { href: "/calculator/welfare", label: "복지 자격 진단", note: "가구원 수·소득으로 기준 중위소득 %와 받을 수 있는 지원" },
];
