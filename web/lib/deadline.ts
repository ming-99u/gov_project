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

/** 오늘 날짜(한국 시간) — YYYY-MM-DD. 서버(UTC 러너 포함)와 브라우저가 같은 날을 보게 한다 */
export function kstToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
}

/**
 * 신청이 끝난 글인가 — 종료일(application_end)이 있으면 그 값, 없으면 마감 문구의 마지막 날짜로 본다.
 * 날짜를 못 읽는 상시·기간 미상은 "끝나지 않았다"로 본다(화면에서 빼지 않는다).
 *
 * 2026-12-03: status='expired' 만 믿지 않고 목록·검색·추천·사이트맵이 **날짜로도 한 번 더** 거르는 기준이다.
 * (수집·마감 정리가 하루 늦게 돌아도 지난 공고가 목록에 새지 않게 — 이중 방어)
 */
export function isPastEnd(
  applicationEnd?: string | null,
  deadlineText?: string | null,
  now: Date = new Date(),
): boolean {
  const end = deadlineEnd(applicationEnd, deadlineText);
  return end !== null && daysUntil(end, now) < 0;
}

/**
 * DB 조회용 "아직 신청 가능한 글" 조건 (PostgREST `.or()` 문자열).
 * 종료일이 비어 있는 글(상시·기간 미상)은 남기고, 종료일이 오늘보다 앞선 글만 뺀다.
 * 화면 단에서 isPastEnd 로 한 번 더 거르므로, 여기서는 넉넉히 남겨도 된다.
 */
export function openEndFilter(today: string = kstToday()): string {
  return `application_end.is.null,application_end.gte.${today}`;
}

/** 오늘(한국 시간) 기준 남은 날짜. 오늘 마감이면 0, 지났으면 음수 */
export function daysUntil(end: string, now: Date = new Date()): number {
  const today = kstToday(now);
  const a = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10));
  const b = Date.UTC(+end.slice(0, 4), +end.slice(5, 7) - 1, +end.slice(8, 10));
  return Math.round((b - a) / 864e5);
}

/**
 * 마감 문구의 마지막 조각에 "까지"를 붙인다 — "2026-11-02 ~ 2026-11-22" → "11월 22일까지".
 * 원문이 이미 "까지"·"이내"로 끝나면 그대로 둔다. 예전에는 무조건 붙여서
 * "사업 공고일 ~ 예산 소진 시까지까지", "종료일 이후 12개월 이내까지"처럼 겹쳐 나왔다.
 */
export function untilSuffix(text: string): string {
  const raw = text.includes(" ~ ") ? (text.split(" ~ ").pop() ?? "").trim() : text.trim();
  return /(까지|이내)$/.test(raw) ? raw : `${raw}까지`;
}

/**
 * 화면 표시용: D-3, 오늘 마감, 마감됨 — 그리고 먼 마감은 날짜로.
 *
 * D-1170 처럼 세 자리를 넘는 D-day 는 읽는 사람에게 아무 의미가 없다(2026-12-04).
 * 4개월(120일)보다 먼 마감은 "2030년 2월까지" 처럼 끝나는 달로 적는다.
 * 2026-12-07 점검: /open 목록에는 이 함수를 거치지 않고 D-n 을 직접 만드는 곳이 있어
 * "D-389"(김포시 백일해 ~2027.12.31)·"D-7329"(경기 광주시 2046년까지)가 그대로 나왔다.
 * 이제 화면에서 마감을 적는 곳은 모두 이 함수를 쓴다(lib/open-hub.ts 포함).
 * end 를 모르는 자리(찜 목록의 날짜만 있는 경우)는 예전처럼 D-N 을 쓴다.
 */
export function dDayLabel(days: number | null, end?: string | null): string {
  if (days === null) return "상시";
  if (days < 0) return "마감됨";
  if (days === 0) return "오늘 마감";
  if (end && /^\d{4}-\d{2}-\d{2}/.test(end) && days > 120) {
    // 1년을 넘게 남은 공고는 연도까지 적는다 — "2027년 12월까지", "2046년 12월까지"
    return `${end.slice(0, 4)}년 ${+end.slice(5, 7)}월까지`;
  }
  return `D-${days}`;
}

/**
 * 화면용 신청 기간 — "2026-10-02 ~ 2026-11-20" 같은 원문 문자열을
 * "10월 2일 ~ 11월 20일" 로 바꾸고 남은 날(D-13)을 함께 준다.
 * 날짜를 못 읽으면 원문 문자열을 그대로 돌려준다 ("연초 공고" 같은 문장).
 */
export function deadlineDisplay(
  deadlineText?: string | null,
  applicationEnd?: string | null,
  now: Date = new Date()
): { text: string; days: number | null; dday: string; closed: boolean } {
  const end = deadlineEnd(applicationEnd, deadlineText);
  if (!end) {
    const raw = (deadlineText ?? "").trim();
    const text = !raw || raw.includes("상시") ? "상시 신청 가능" : raw;
    return { text, days: null, dday: "상시", closed: false };
  }
  const days = daysUntil(end, now);
  const dates = Array.from((deadlineText ?? "").matchAll(DATE_RE)).map((m) => `${+m[2]}월 ${+m[3]}일`);
  // 올해가 아닌 해에 끝나면 연도를 붙인다 — "2월 17일 ~ 2월 16일" 처럼 보이지 않게
  // (러너·서버가 UTC 여도 한국 날짜로 센다 — 연말·연초에 하루가 다르게 보이던 곳)
  const endYear = +end.slice(0, 4);
  const kstYear = +kstToday(now).slice(0, 4);
  const endLabel = `${endYear !== kstYear ? `${endYear}년 ` : ""}${+end.slice(5, 7)}월 ${+end.slice(8, 10)}일`;
  const text = dates.length >= 2 ? `${dates[0]} ~ ${endLabel}` : `${endLabel}까지`;
  return { text, days, dday: dDayLabel(days, end), closed: days < 0 };
}
