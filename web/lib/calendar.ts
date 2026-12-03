/**
 * 마감일을 내 캘린더에 저장 — 구글 캘린더 주소와 .ics 파일 내용을 만든다.
 *
 * 서버 라우트를 두지 않고 브라우저에서만 만든다. 상세 페이지는 `revalidate = false` 로 배포 때 그린
 * HTML 을 그대로 쓰는데(docs/isr-cache.md), 저장 버튼 하나 때문에 요청마다 서버가 파일을 만들면
 * 그 정적 캐시가 깨진다. 그래서 문자열 조립만 하는 순수 함수로 두고 화면(AddToCalendar.tsx)이 부른다.
 *
 * 일정은 마감일 하루짜리 종일 일정으로 넣고, 알림(VALARM)을 3일 전·1일 전 두 번 둔다.
 * 구글 캘린더 주소(render?action=TEMPLATE)는 알림을 지정하는 파라미터가 없어서, 알림까지 원하면
 * .ics 로 받아야 한다 — 화면에서도 그렇게 안내한다.
 */

export interface CalendarEvent {
  title: string;
  /** 마감일 YYYY-MM-DD — 종일 일정의 시작일 */
  date: string;
  /** 종일 일정의 끝일(다음 날, ICS 는 끝일을 포함하지 않는다) */
  endDate: string;
  details: string;
  url: string;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** YYYY-MM-DD 인가 (형식만 본다 — 2026-02-31 같은 값은 달력이 알아서 넘긴다) */
export function isCalendarDate(value?: string | null): value is string {
  const m = DATE_RE.exec((value ?? "").trim());
  if (!m) return false;
  const month = Number(m[2]);
  const day = Number(m[3]);
  return month >= 1 && month <= 12 && day >= 1 && day <= 31;
}

/** 하루 더한 날짜 — ICS 의 DTEND 는 종일 일정에서 '끝 다음 날'이다 */
export function nextDay(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + 1));
  return t.toISOString().slice(0, 10);
}

/**
 * 저장할 일정 — 마감일이 없거나 형식이 다르면 null (버튼을 그리지 않는다).
 * `summary` 는 지원 내용 한 줄, `agency` 는 주관 기관. 설명에는 공고 주소를 반드시 넣는다
 * (캘린더에서 다시 이 페이지로 돌아올 수 있게).
 */
export function calendarEvent(input: {
  title: string;
  end?: string | null;
  url: string;
  summary?: string | null;
  agency?: string | null;
}): CalendarEvent | null {
  const end = (input.end ?? "").trim();
  if (!isCalendarDate(end) || !input.title) return null;
  const lines = [
    input.summary ? String(input.summary).replace(/\s+/g, " ").trim().slice(0, 200) : "",
    input.agency ? `주관: ${input.agency}` : "",
    `신청 마감일: ${end}`,
    `공고: ${input.url}`,
    "복지모아에서 저장한 일정이에요.",
  ].filter(Boolean);
  return {
    title: `[마감] ${input.title}`,
    date: end,
    endDate: nextDay(end),
    details: lines.join("\n"),
    url: input.url,
  };
}

/**
 * 구글 캘린더에 바로 넣는 주소 (render?action=TEMPLATE).
 * 올데이 일정은 `dates=YYYYMMDD/YYYYMMDD`(끝일 포함하지 않음)로 보낸다.
 */
export function googleCalendarUrl(ev: CalendarEvent): string {
  const compact = (d: string) => d.replace(/-/g, "");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: ev.title,
    dates: `${compact(ev.date)}/${compact(ev.endDate)}`,
    details: ev.details,
    ctz: "Asia/Seoul",
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** ICS 본문에 넣을 수 없는 문자를 규칙대로 바꾼다 (RFC 5545 3.3.11) */
export function icsEscape(text: string): string {
  return String(text ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/**
 * 75 옥텟을 넘는 줄은 접는다(RFC 5545 3.1). 한글은 한 글자가 3옥텟이라 바이트로 세어야 하고,
 * 글자 중간에서 자르면 깨지므로 코드포인트 단위로 센다.
 */
export function foldIcsLine(line: string): string {
  const bytes = (s: string) => new TextEncoder().encode(s).length;
  const out: string[] = [];
  let current = "";
  let currentBytes = 0;
  for (const ch of line) {
    const size = bytes(ch);
    // 이어지는 줄은 앞의 공백 1옥텟을 쓴다 — 첫 줄만 75옥텟을 다 쓴다
    const limit = out.length === 0 ? 75 : 74;
    if (currentBytes + size > limit) {
      out.push(current);
      current = "";
      currentBytes = 0;
    }
    current += ch;
    currentBytes += size;
  }
  out.push(current);
  return out.join("\r\n ");
}

/** UID — 같은 공고·같은 날짜면 같은 값이 나오게(다시 받아도 일정이 겹치지 않게) */
function uidFor(ev: CalendarEvent): string {
  let h = 0;
  const seed = `${ev.url}|${ev.date}`;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return `${h.toString(16)}-${ev.date.replace(/-/g, "")}@gov.mmiinngg.com`;
}

/** 저장 시각(DTSTAMP) — 지금 시각을 UTC 로. 인자를 주면 그 시각(테스트용) */
function stamp(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    `${now.getUTCFullYear()}${p(now.getUTCMonth() + 1)}${p(now.getUTCDate())}` +
    `T${p(now.getUTCHours())}${p(now.getUTCMinutes())}${p(now.getUTCSeconds())}Z`
  );
}

/**
 * .ics 파일 내용 — 아이폰 캘린더·아웃룩·삼성 캘린더가 그대로 읽는다.
 * 알림은 마감 3일 전(P3D)·1일 전(P1D) 두 번, 종일 일정 기준 자정에 울린다.
 */
export function icsContent(ev: CalendarEvent, now: Date = new Date()): string {
  const compact = (d: string) => d.replace(/-/g, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//복지모아//마감일 저장//KO",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uidFor(ev)}`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART;VALUE=DATE:${compact(ev.date)}`,
    `DTEND;VALUE=DATE:${compact(ev.endDate)}`,
    `SUMMARY:${icsEscape(ev.title)}`,
    `DESCRIPTION:${icsEscape(ev.details)}`,
    `URL:${ev.url}`,
    "TRANSP:TRANSPARENT",
    "BEGIN:VALARM",
    "TRIGGER:-P3D",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsEscape(`${ev.title} 마감 3일 전이에요`)}`,
    "END:VALARM",
    "BEGIN:VALARM",
    "TRIGGER:-P1D",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsEscape(`${ev.title} 내일 마감이에요`)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${lines.map(foldIcsLine).join("\r\n")}\r\n`;
}

/** 내려받을 파일 이름 — 사업명에서 파일 이름에 못 쓰는 글자만 뺀다 */
export function icsFileName(title: string): string {
  const base = String(title ?? "")
    .replace(/[\\/:*?"<>|]/g, "")
    .replace(/\s+/g, "-")
    .trim()
    .slice(0, 40);
  return `${base || "지원사업-마감일"}-마감일.ics`;
}
