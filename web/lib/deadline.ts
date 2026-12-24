/**
 * 마감일 계산 — 찜 목록 정렬과 마감 임박 알림(D-7, D-1)에 쓴다.
 * 서버(크론)와 브라우저 모두에서 쓰므로 외부 의존성 없이 작성한다.
 */

const DATE_RE = /(\d{4})[-.](\d{1,2})[-.](\d{1,2})/g;

/**
 * 마감일로 믿을 수 있는 마지막 날 — **내년 12월 31일**(lib/deadline.ts 의 `deadlineCap`).
 *
 * 2026-12-10 점검: `부산 청년 월세 20만원`(DB 종료일 2038-12-31)이 화면 3곳과 JSON-LD
 * `validThrough` 에 "2038년 12월 31일까지"로 나가고, `경기 광주시 쌍둥이 임산부 교통비`는
 * DB 종료일이 2046-12-31 이었다. 수집·파싱이 만들어 낸 값이라 그대로 믿으면 사용자가
 * 없는 마감을 확인하러 원문으로 간다. 내년 말보다 먼 날짜는 마감으로 쓰지 않고
 * '기간 확인'으로 보여 주며 구조화 데이터에서도 뺀다.
 */
export function deadlineCap(now: Date = new Date()): string {
  return `${Number(kstToday(now).slice(0, 4)) + 1}-12-31`;
}

/** 마감일로 쓸 수 있는 값인가 — 형식이 맞고 내년 말을 넘지 않아야 한다 */
export function isPlausibleDeadlineEnd(end?: string | null, now: Date = new Date()): boolean {
  if (!end || !/^\d{4}-\d{2}-\d{2}/.test(end)) return false;
  return end.slice(0, 10) <= deadlineCap(now);
}

/**
 * 날짜 없이 적히는 '열린 종료' — 예산 소진 시(까지)·상시·수시·마감 시·추후 공지.
 * 2026-12-15 점검: `2026-01-02 ~ 예산 소진 시까지` 의 **시작일**을 마감으로 읽어, 지금도 접수 중인
 * 공고 2건(서대문구 아빠 육아휴직장려금·동작구 친환경 보일러)이 '마감됨'이 되고 목록·검색·사이트맵에서
 * 통째로 사라졌다. 예산이 남아 있는 한 받는 사업은 날짜로 마감을 정하지 않는다.
 */
const OPEN_END_RE = /(?:예산|사업비|재원|기금)\s*소진|소진\s*시|상시|수시|연중|마감\s*시|모집\s*시|기간\s*미정|추후\s*공지|별도\s*공지|예산\s*범위/;

/** 회차 일정 안의 짧은 날짜 표기 — "1.7." · "4/8" (연도 없이 월·일만 적는 회차 문구) */
const ROUND_DATE_RE = /\d{1,2}\s*[./]\s*\d{1,2}/;

/**
 * 열린 종료 문구만 떼어 낸다 — "2026-01-02 ~ 예산 소진 시까지" → "예산 소진 시까지" (없으면 null)
 *
 * 회차가 여러 개인 문구는 자르지 않고 원문 전체를 돌려준다 (2026-12-24 충북 소상공인 이차보전:
 * "1회 1.7.~소진 시까지 · 2회 4.8.~소진 시까지 · 3회 8.19.~소진 시까지"). 첫 "소진 시"부터 자르면
 * "1회 1.7.~" 처럼 앞 회차의 시작일이 사라졌다.
 */
function openEndPhrase(raw: string): string | null {
  const at = raw.search(OPEN_END_RE);
  if (at < 0) return null;
  const parts = raw
    .split(/[·;/\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  // 조각이 둘 이상이고 날짜·열린 종료 문구가 두 조각 이상에 있으면 회차 일정이다
  const dated = parts.filter((s) => OPEN_END_RE.test(s) || ROUND_DATE_RE.test(s));
  if (parts.length >= 2 && dated.length >= 2) {
    const whole = raw.trim();
    return whole.length >= 2 ? whole : null;
  }
  const phrase = raw.slice(at).replace(/^[~∼～\-–\s]+/, "").trim();
  return phrase.length >= 2 ? phrase : null;
}

/**
 * 날짜 **하나**만 있는 문구에서 그 날짜가 시작일인가 — 뒤가 열린 종료이거나 구간 표시로 끝날 때.
 *
 *   "2026-01-02 ~ 예산 소진 시까지" → 시작일(마감 없음)
 *   "2026-01-02부터"                  → 시작일(마감 없음)
 *   "2026-01-02 ~"                     → 시작일만 적힌 문구(마감 없음)
 *   "2026-12-31 마감"                  → 마감일(그대로 쓴다)
 *   "2026-12-31 (예산 소진 시 조기 마감)" → 마감일(예산 소진은 '조기 마감' 조건일 뿐)
 *
 * 그래서 '예산 소진' 낱말만 보고 끊지 않고, **그 앞에 다른 말(마감·까지 등)이 없을 때**만 시작일로 본다.
 * 날짜가 둘 이상이면 마지막 날짜가 종료일이므로 건드리지 않는다.
 */
function isStartOnlyDate(text: string, dates: RegExpMatchArray[]): boolean {
  if (dates.length !== 1) return false;
  const match = dates[0];
  const tail = text.slice((match.index ?? 0) + match[0].length);
  const openAt = tail.search(OPEN_END_RE);
  if (openAt >= 0) {
    // 날짜와 열린 종료 문구 사이에 마감·까지 같은 말이 없어야 구간의 끝 자리다.
    // 2026-12-23 점검: 괄호 요일(`(월)`·`(월요일)`)과 날짜 꼬리 점(`2026.02.02.`)을 구간 표시로 본다 —
    // "2026.02.02.(월) ~ 예산 소진 시까지" 의 요일 때문에 시작일로 판정하지 못해 시작일이 마감으로 읽혔다
    // (창원시 전세보증금반환보증: 마감됨 → 목록·사이트맵·통계·llms 누락).
    const between = tail
      .slice(0, openAt)
      .replace(/\(\s*[월화수목금토일]\s*(?:요일)?\s*\)/g, "")
      .replace(/[월화수목금토일]\s*요일/g, "");
    return /^[\s.~∼～\-–·,/부터이후]*$/.test(between);
  }
  // 날짜 뒤가 구간 표시뿐 — "2026-01-02 ~" · "2026-01-02부터"
  return !/\d/.test(tail) && /[~∼～\-–]|부터/.test(tail);
}

/**
 * 마감 날짜(YYYY-MM-DD). application_end 가 있으면 그 값, 없으면 마감 문구의 마지막 날짜.
 *   "2026-11-02 ~ 2026-11-22" → "2026-11-22", "상시" → null,
 *   "2026-01-02 ~ 예산 소진 시까지" → null (시작일만 있고 마감은 열려 있다 — 2026-12-15)
 * 내년 말(`deadlineCap`)보다 먼 날짜는 null — 화면은 '기간 확인'으로 보여 준다.
 */
export function deadlineEnd(applicationEnd?: string | null, deadlineText?: string | null, now: Date = new Date()): string | null {
  // application_end 에 "2026-01-01 ~ 2030-02-16" 처럼 범위가 들어온 행이 있다 — 첫 날짜(시작일)가 아니라
  // 마지막 날짜(종료일)를 쓴다. 시작일을 마감으로 읽으면 기간이 시작하자마자 "마감"이 된다.
  if (applicationEnd) {
    const ends = Array.from(applicationEnd.matchAll(DATE_RE)) as RegExpMatchArray[];
    if (ends.length && !isStartOnlyDate(applicationEnd, ends)) {
      const last = ends[ends.length - 1];
      const end = `${last[1]}-${last[2].padStart(2, "0")}-${last[3].padStart(2, "0")}`;
      return isPlausibleDeadlineEnd(end, now) ? end : null;
    }
    if (ends.length) return null; // 시작일만 적힌 값 — 마감을 지어내지 않는다
  }
  if (!deadlineText || deadlineText.includes("상시")) return null;
  const all = Array.from(deadlineText.matchAll(DATE_RE)) as RegExpMatchArray[];
  if (!all.length) return null;
  if (isStartOnlyDate(deadlineText, all)) return null;
  const last = all[all.length - 1];
  const end = `${last[1]}-${last[2].padStart(2, "0")}-${last[3].padStart(2, "0")}`;
  return isPlausibleDeadlineEnd(end, now) ? end : null;
}

/**
 * 마감일 자리에 **믿을 수 없는 날짜**가 적혀 있는가 — 끝났는지 아닌지가 아니라
 * "수집·파싱이 만든 2038·2046년"을 '기간 확인'으로 보여 주기 위한 판정이다.
 */
export function hasImplausibleDeadlineEnd(
  applicationEnd?: string | null,
  deadlineText?: string | null,
  now: Date = new Date()
): boolean {
  const cap = deadlineCap(now);
  const candidates: string[] = [];
  if (applicationEnd && /^\d{4}-\d{2}-\d{2}/.test(applicationEnd)) {
    for (const m of applicationEnd.matchAll(DATE_RE)) candidates.push(`${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`);
  }
  if (deadlineText) {
    for (const m of deadlineText.matchAll(DATE_RE)) candidates.push(`${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`);
  }
  return candidates.some((end) => end > cap);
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
 * 상대 기한 — 마감일이 정해지지 않은(상시) 제도에서 "출산일로부터 1년 이내" 처럼
 * **신청하는 사람마다 기한이 달라지는** 조건. 상대 기한이 있는 제도를 '상시 신청 가능' 으로만
 * 적으면 같은 화면의 '한눈에 보기 · 언제'(같은 조건 문장)와 모순된다(2026-12-11 점검:
 * 정읍시 100세 장수축하 물품·거창군 출산축하금 등).
 *
 * "…부터/…로부터 N년·N개월·N주·N일 이내·안에" 만 본다 — "1년 이상 거주" 같은 자격 조건은 걸리지 않는다.
 */
const RELATIVE_DEADLINE_RE = /(?:부터|로부터)\s*\d+\s*(?:년|개월|주|일)\s*(?:이내|안|내)(?:에)?/;

/**
 * 상대 기한 조건 문장을 그대로 돌려준다(없으면 null).
 * 가공이 뽑은 '언제'(guide.quick.when)를 그대로 쓰므로 원문에 없는 말을 만들지 않는다.
 * 너무 길면(괄호 안 예외 설명 등) 카드·요약 칸에 맞게 자른다.
 */
export function relativeDeadlineText(text?: string | null, limit = 60): string | null {
  const raw = (text ?? "").trim();
  if (!raw || !RELATIVE_DEADLINE_RE.test(raw)) return null;
  return raw.length > limit ? `${raw.slice(0, limit - 1).trimEnd()}…` : raw;
}

/**
 * 분기·차수로 나뉜 신청 일정의 한 칸 — 시작·종료를 날짜로 갖는다.
 */
export interface ScheduleSlot {
  /** "2026년 1분기" 같은 표기 */
  label: string;
  /** YYYY-MM-DD */
  start: string;
  /** YYYY-MM-DD */
  end: string;
}

/**
 * "(26년 1분기) 3.3. ~ 4.1. (2분기) 6.1. ~ 6.30. (3분기) 9.1. ~ 10.2. (4분기) 11.2. ~ 12.01." 처럼
 * **분기·차수별로 여러 번** 접수하는 공고의 일정을 칸별로 나눠 읽는다(2026-12-12 점검: 경기도청년기본소득).
 *
 * 이런 문구는 해가 네 자리로 적히지 않아(`3.3.`·`26년`) deadlineEnd 가 날짜를 못 읽고, 상세 상단
 * '신청 기간' 에 원문이 세 줄로 그대로 나갔다 — 헤더만 보면 지금 접수 중인지 마감인지 알 수 없었다.
 * 표기가 두 칸 이상이고 날짜 범위를 읽을 수 있을 때만 돌려준다(일반 기간 문구는 건드리지 않는다).
 */
export function scheduleSlots(text?: string | null, now: Date = new Date()): ScheduleSlot[] {
  const raw = (text ?? "").trim();
  if (!raw) return [];
  // 분기/차수/회차 이름표 위치 — "(26년 1분기)"·"(2분기)"·"3차수"
  const labelRe = /\(?\s*(?:(\d{2}|\d{4})\s*년\s*)?(\d{1,2})\s*(분기|차수|회차)\s*\)?/g;
  const marks: { at: number; end: number; quarter: number; unit: string; year: number | null }[] = [];
  for (let m = labelRe.exec(raw); m; m = labelRe.exec(raw)) {
    const year = m[1] ? Number(m[1]) : null;
    marks.push({
      at: m.index,
      end: m.index + m[0].length,
      quarter: Number(m[2]),
      unit: m[3],
      // "26년" 은 2026년 — 두 자리 연도는 2000년대로 읽는다
      year: year === null ? null : year < 100 ? 2000 + year : year,
    });
  }
  if (marks.length < 2) return [];

  const pad = (n: number) => String(n).padStart(2, "0");
  const validDate = (y: number, mo: number, d: number) => {
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
    const t = new Date(Date.UTC(y, mo - 1, d));
    return t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
  };
  let year = marks.find((k) => k.year !== null)?.year ?? Number(kstToday(now).slice(0, 4));
  const slots: ScheduleSlot[] = [];
  let prevMonth = 0;
  marks.forEach((mark, i) => {
    // 한 칸의 날짜 범위는 다음 분기 이름표 앞까지의 글에서 찾는다 — "3.3. ~ 4.1."
    const body = raw.slice(mark.end, i + 1 < marks.length ? marks[i + 1].at : raw.length);
    const range = body.match(/(\d{1,2})\s*\.\s*(\d{1,2})\s*\.?\s*[~∼～\-–]\s*(\d{1,2})\s*\.\s*(\d{1,2})/);
    if (!range) return;
    const sm = Number(range[1]);
    const sd = Number(range[2]);
    const em = Number(range[3]);
    const ed = Number(range[4]);
    // 해를 넘겨 이어지는 일정(4분기 → 다음 해 1분기)은 시작 월이 줄어드는 것으로 본다
    if (prevMonth && sm < prevMonth) year += 1;
    prevMonth = sm;
    const endYear = em < sm ? year + 1 : year;
    if (!validDate(year, sm, sd) || !validDate(endYear, em, ed)) return;
    slots.push({
      label: `${year}년 ${mark.quarter}${mark.unit}`,
      start: `${year}-${pad(sm)}-${pad(sd)}`,
      end: `${endYear}-${pad(em)}-${pad(ed)}`,
    });
  });
  return slots;
}

/** 분기·차수 일정 → 화면 문구. 지금 접수 중인 칸이 있으면 D-day 까지, 없으면 다음·마지막 칸 */
function scheduleDisplay(
  slots: ScheduleSlot[],
  now: Date
): { text: string; days: number | null; dday: string; closed: boolean } {
  const today = kstToday(now);
  const range = (s: ScheduleSlot) =>
    `${s.label}(${+s.start.slice(5, 7)}월 ${+s.start.slice(8, 10)}일~${+s.end.slice(5, 7)}월 ${+s.end.slice(8, 10)}일)`;
  const current = slots.find((s) => s.start <= today && today <= s.end);
  if (current) {
    const days = daysUntil(current.end, now);
    return { text: `${range(current)} 접수 중`, days, dday: dDayLabel(days, current.end), closed: days < 0 };
  }
  const next = slots.find((s) => s.start > today);
  if (next) return { text: `${range(next)} 접수 예정`, days: null, dday: "접수 예정", closed: false };
  const last = slots[slots.length - 1];
  return { text: `${range(last)} 접수 마감`, days: null, dday: "정기 접수", closed: false };
}

/**
 * 화면용 신청 기간 — "2026-10-02 ~ 2026-11-20" 같은 원문 문자열을
 * "10월 2일 ~ 11월 20일" 로 바꾸고 남은 날(D-13)을 함께 준다.
 * 날짜를 못 읽으면 원문 문자열을 그대로 돌려준다 ("연초 공고" 같은 문장).
 *
 * whenText(가공의 '언제' 문장)를 넘기면, 마감일이 없고 상대 기한만 있는 제도는
 * "상시 신청 가능" 대신 그 조건을 보여 준다 — 배지는 '상시 접수'(언제든 접수는 한다).
 */
export function deadlineDisplay(
  deadlineText?: string | null,
  applicationEnd?: string | null,
  now: Date = new Date(),
  whenText?: string | null
): { text: string; days: number | null; dday: string; closed: boolean } {
  const end = deadlineEnd(applicationEnd, deadlineText, now);
  if (!end) {
    // 분기·차수별로 여러 번 접수하는 공고 — 원문을 세 줄로 늘어놓는 대신 지금 어느 칸인지 한 줄로
    const schedule = scheduleSlots(deadlineText, now);
    if (schedule.length >= 2) return scheduleDisplay(schedule, now);
    const raw = (deadlineText ?? "").trim();
    // 내년 말을 넘는 날짜(2038·2046년)는 마감일이 아니라 수집 오류다 — 원문 확인으로 돌린다(2026-12-10)
    if (hasImplausibleDeadlineEnd(applicationEnd, deadlineText, now)) {
      return { text: "기간 확인", days: null, dday: "기간 확인", closed: false };
    }
    const always = !raw || raw.includes("상시");
    // 시작일만 있고 마감이 열려 있는 문구 — "2026-01-02 ~ 예산 소진 시까지" 의 조건만 보여 준다
    // (2026-12-15: 시작일을 마감으로 읽어 '마감됨'이 되던 두 글)
    const open = always ? null : openEndPhrase(raw);
    if (open) return { text: open, days: null, dday: "상시", closed: false };
    const condition = always ? relativeDeadlineText(whenText) : null;
    if (condition) {
      return { text: condition, days: null, dday: "상시 접수", closed: false };
    }
    const text = always ? "상시 신청 가능" : raw;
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
