/**
 * 마감일 계산 — 찜 목록 정렬과 마감 임박 알림(D-7, D-1)에 쓴다.
 * 서버(크론)와 브라우저 모두에서 쓰므로 외부 의존성 없이 작성한다.
 */

const DATE_RE = /(\d{4})[-.](\d{1,2})[-.](\d{1,2})/g;

/**
 * 마감 날짜(YYYY-MM-DD). application_end 가 있으면 그 값, 없으면 마감 문구의 마지막 날짜.
 *   "2026-11-02 ~ 2026-11-22" → "2026-11-22", "상시" → null
 */
export function deadlineEnd(applicationEnd?: string | null, deadlineText?: string | null): string | null {
  if (applicationEnd && /^\d{4}-\d{2}-\d{2}/.test(applicationEnd)) return applicationEnd.slice(0, 10);
  if (!deadlineText || deadlineText.includes("상시")) return null;
  const all = Array.from(deadlineText.matchAll(DATE_RE));
  const last = all[all.length - 1];
  if (!last) return null;
  return `${last[1]}-${last[2].padStart(2, "0")}-${last[3].padStart(2, "0")}`;
}

/** 오늘(한국 시간) 기준 남은 날짜. 오늘 마감이면 0, 지났으면 음수 */
export function daysUntil(end: string, now: Date = new Date()): number {
  const kstToday = new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
  const a = Date.UTC(+kstToday.slice(0, 4), +kstToday.slice(5, 7) - 1, +kstToday.slice(8, 10));
  const b = Date.UTC(+end.slice(0, 4), +end.slice(5, 7) - 1, +end.slice(8, 10));
  return Math.round((b - a) / 864e5);
}

/** 화면 표시용: D-3, 오늘 마감, 마감됨 */
export function dDayLabel(days: number | null): string {
  if (days === null) return "상시";
  if (days < 0) return "마감됨";
  if (days === 0) return "오늘 마감";
  return `D-${days}`;
}
