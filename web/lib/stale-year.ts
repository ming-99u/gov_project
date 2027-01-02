/**
 * 지원사업 상세 상단 '원문에서 올해 기준 확인 필요' 배지 — 신청 기간·금액 기준에 지난 연도가 남은 글 (2027-01-02).
 *
 * 2027-01-02 점검: 원문 갱신일이 새해인데도 기간·금액이 작년·재작년 기준 그대로인 글이 공개됐다.
 *   · 군포시 청년 학자금대출 2건 — 신청 기간 "2026년 상반기 예정"
 *   · 당진시 월동난방비 — "원문에는 2023년 12월 기준 12만원 예정"
 *   · 부산 공공예식장 작은 결혼식 — 신청 기간 "2026년 1월~예산 범위 내"
 * 본문·FAQ 에는 '확인 필요' 안내가 있어도 제목 아래 '신청 기간'과 카드에는 그대로라, 상세 맨 위 배지로 바로 보이게 한다.
 * 값 자체를 고치는 것은 원문 확인이 필요한 일이라 하지 않는다 — 이용자가 원문에서 올해 기준을 확인하도록 이끈다.
 */
import { kstToday } from "./deadline";

export const STALE_YEAR_LABEL = "원문에서 올해 기준 확인 필요";

/** 이 해가 적힌 기간·금액 기준은 올해 기준으로 다시 확인해야 한다 */
export interface StaleYearNotice {
  label: string;
  /** 왜 배지가 떴는지 — 한 줄 안내 */
  reason: string;
  years: number[];
  fields: ("신청 기간" | "금액 기준")[];
}

export interface StaleYearInput {
  /** programs.deadline — 신청 기간 원문 문구 */
  deadline?: string | null;
  /** programs.amount — 지원 금액 */
  amount?: string | null;
  /** 해설의 '언제' — 신청 기간이 마감일 칸이 아니라 여기에만 있는 글 */
  quickWhen?: string | null;
  /** 해설의 '얼마' — 금액 기준이 여기에만 있는 글 */
  quickAmount?: string | null;
  /** 마감으로 내려간 글에는 마감 안내가 이미 있어 배지를 띄우지 않는다 */
  expired?: boolean;
  now?: Date;
}

const YEAR_RE = /(?<!\d)(20\d{2})(?!\d)/g;
// 금액 기준으로 읽는 말 — "2023년 12월 기준", "2026년 기준중위소득", "2026년 보육료 지원 단가", "2025년도 기준"
const BASIS_RE = /(?<!\d)(20\d{2})\s*년도?\s*[^.\n]{0,24}?(?:기준|예정|고시|단가)/g;

function yearsIn(text: string): number[] {
  return Array.from(text.matchAll(YEAR_RE), (m) => Number(m[1]));
}

/**
 * 신청 기간 문구의 지난 연도 — 올해·내년 연도가 함께 있으면 이미 갱신된 기간(예: "2026-12-10 ~ 2027-01-05")이라 보지 않는다.
 * "상시(2025. 11. 3. ~ 계속)" 처럼 계속 이어지는 기간도 뺀다.
 */
function staleDeadlineYears(text: string, currentYear: number): number[] {
  if (!text || /계속|상시/.test(text)) return [];
  const years = yearsIn(text);
  if (!years.length || years.some((y) => y >= currentYear)) return [];
  return [...new Set(years.filter((y) => y < currentYear))];
}

/** 금액 칸에서 '지난 연도 기준·예정·고시·단가'로 적힌 연도 — 올해 이후 연도를 함께 말하면 이미 갱신된 글 */
function staleBasisYears(text: string, currentYear: number): number[] {
  if (!text) return [];
  const years = yearsIn(text);
  if (!years.length || years.some((y) => y >= currentYear)) return [];
  const found = Array.from(text.matchAll(BASIS_RE), (m) => Number(m[1])).filter((y) => y < currentYear);
  return [...new Set(found)];
}

export function staleYearNotice(input: StaleYearInput): StaleYearNotice | null {
  if (input.expired) return null;
  const currentYear = Number(kstToday(input.now ?? new Date()).slice(0, 4));

  const deadlineYears = new Set<number>();
  for (const text of [input.deadline, input.quickWhen]) {
    if (!text) continue;
    for (const y of staleDeadlineYears(text, currentYear)) deadlineYears.add(y);
  }
  const basisYears = new Set<number>();
  for (const text of [input.amount, input.quickAmount]) {
    if (!text) continue;
    for (const y of staleBasisYears(text, currentYear)) basisYears.add(y);
  }

  if (!deadlineYears.size && !basisYears.size) return null;
  const fields: ("신청 기간" | "금액 기준")[] = [];
  const reasons: string[] = [];
  const years = new Set<number>();
  if (deadlineYears.size) {
    fields.push("신청 기간");
    for (const y of deadlineYears) years.add(y);
    reasons.push(
      `신청 기간에 ${[...deadlineYears].sort().join("·")}년이 남아 있어요. 올해(${currentYear}년) 일정은 원문에서 확인하세요.`
    );
  }
  if (basisYears.size) {
    fields.push("금액 기준");
    for (const y of basisYears) years.add(y);
    reasons.push(
      `금액 기준에 ${[...basisYears].sort().join("·")}년이 적혀 있어요. 해마다 달라질 수 있으니 올해(${currentYear}년) 기준은 원문에서 확인하세요.`
    );
  }
  return { label: STALE_YEAR_LABEL, reason: reasons.join(" "), years: [...years].sort(), fields };
}
