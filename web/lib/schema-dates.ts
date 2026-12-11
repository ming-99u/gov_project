/**
 * 구조화 데이터(JSON-LD)에 넣는 날짜·시각 값 — **항상 시간대가 붙은 완전한 ISO 8601**로 만든다.
 *
 * 왜 (2026-12-11): 구글 서치콘솔이 gov.mmiinngg.com·mmiinngg.com 에
 * "datetime 속성의 시간대 누락", "datetime 값이 잘못됨"(datePublished) 경고를 보냈다.
 * 라이브 JSON-LD 를 확인해 보니 원인이 둘이었다.
 *   ① 날짜만 넘기던 곳 — `"dateModified":"2026-12-11"` (시각·시간대 없음)
 *      · guides/compares 의 UPDATED, `curated_pages.verified_at`, `programs.source_updated_at`(DATE)
 *   ② DB timestamptz 를 그대로 넘기던 곳 — `"datePublished":"2026-12-10T21:31:37.468526+00:00"`
 *      · 초 이하 소수점 6자리(마이크로초)를 구글이 날짜 값으로 읽지 못한다
 * 그래서 구조화 데이터의 datePublished·dateModified·validThrough 등 날짜 자리는
 * 전부 이 함수를 거쳐 "YYYY-MM-DDTHH:MM:SS(.SSS)?±HH:MM" 한 모양으로 내보낸다.
 *
 * 규칙
 *  - 날짜만(YYYY-MM-DD, 2026.12.10, 2026/12/10) → 그날 0시 **한국 시간**(+09:00)
 *  - 시간대가 없는 날짜·시각 → 한국 시간(+09:00). 화면 표시·수집 기준이 KST 이기 때문
 *  - `Z` → `+00:00` (시간대를 명시적으로 쓴다)
 *  - `+0900` 처럼 콜론 없는 시간대 → `+09:00`
 *  - 소수점 이하가 3자리를 넘으면 밀리초까지만 남긴다
 *  - 읽을 수 없거나 달력에 없는 날(2026-02-30)은 undefined — 잘못된 값을 내보내지 않는다
 */

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_TIME =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.(\d+))?(Z|[+-]\d{2}:?\d{2})?$/i;
const DOTTED = /^(\d{4})[./](\d{2})[./](\d{2})(.*)$/;

/** 달력에 실제로 있는 날인가 (2월 30일 같은 값을 구조화 데이터에 내보내지 않게) */
function isRealDate(year: string, month: string, day: string): boolean {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (m < 1 || m > 12 || d < 1) return false;
  const days = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return d <= days[m - 1];
}

/** 시간대 표기 — 없으면 한국(+09:00), Z 는 +00:00, 콜론 없는 +0900 은 +09:00 */
function timeZone(zone: string | undefined): string {
  if (!zone) return "+09:00";
  if (/^z$/i.test(zone)) return "+00:00";
  return zone.includes(":") ? zone : `${zone.slice(0, 3)}:${zone.slice(3)}`;
}

/**
 * 구조화 데이터용 ISO 8601 날짜·시각. 값이 없거나 읽을 수 없으면 undefined.
 * (undefined 를 그대로 두면 JSON.stringify 가 그 필드를 빼 준다 — 틀린 날짜보다 낫다)
 */
export function isoDateTime(value?: string | null): string | undefined {
  const raw = String(value ?? "").trim();
  if (!raw) return undefined;

  // 화면 표시용(shortDate → "2026.12.10")을 그대로 넘겨도 받는다. 소수점 초는 건드리지 않게 날짜 부분만 바꾼다
  const dotted = raw.match(DOTTED);
  const s = dotted ? `${dotted[1]}-${dotted[2]}-${dotted[3]}${dotted[4]}` : raw;

  const dateOnly = s.match(DATE_ONLY);
  if (dateOnly) {
    const [, y, m, d] = dateOnly;
    if (!isRealDate(y, m, d)) return undefined;
    return `${y}-${m}-${d}T00:00:00+09:00`;
  }

  const full = s.match(DATE_TIME);
  if (!full) return undefined;
  const [, y, m, d, hh, mm, ss, frac, zone] = full;
  if (!isRealDate(y, m, d) || Number(hh) > 23 || Number(mm) > 59 || Number(ss ?? 0) > 59) return undefined;

  // 초 이하 소수점 — 밀리초(3자리)까지만. 6자리 마이크로초가 '값이 잘못됨' 경고의 원인이었다
  const ms = frac ? `.${frac.slice(0, 3).padEnd(3, "0")}` : "";
  return `${y}-${m}-${d}T${hh}:${mm}:${ss ?? "00"}${ms}${timeZone(zone)}`;
}

/**
 * 구조화 데이터에 실제로 들어간 값이 우리가 정한 모양인지 확인한다 (회귀 테스트·점검용).
 * "YYYY-MM-DDTHH:MM:SS" + 선택적 ".SSS" + 반드시 ±HH:MM
 */
export function isIsoDateTime(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?[+-]\d{2}:\d{2}$/.test(value);
}
