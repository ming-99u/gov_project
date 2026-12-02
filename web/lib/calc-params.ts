/**
 * 계산기 주소 파라미터 — `/calculator/welfare?household=3&income=450&age=youth`
 *
 * 왜: AI 에이전트(ChatGPT·Claude·Perplexity)가 답변에 계산기 링크를 넣을 때, 사용자가 그 링크를 누르면
 * 빈 계산기가 아니라 **이미 조건이 채워진 결과**를 보게 하려는 것이다(lib/llms.txt 목록에도 예시를 적는다).
 *
 * 원칙
 *  - 서버 렌더는 건드리지 않는다. 주소는 브라우저가 붙은 뒤에 읽는다(lib/use-calc-prefill.ts).
 *    계산기 HTML 은 그대로 정적(ISR)으로 남아 검색엔진·AI 크롤러가 첫 화면을 읽는다.
 *  - 이상한 값은 조용히 버린다 — 계산기는 빈 칸으로 시작하고 오류를 내지 않는다.
 *  - 금액은 원·만 원 어느 쪽으로 와도 읽는다. 규칙은 아래 `paramMoney` 설명 참고.
 */

/** `?a=1&b=2` 또는 `a=1&b=2` — 앞의 ? 는 있어도 없어도 된다 */
export function calcSearchParams(search: string): URLSearchParams {
  return new URLSearchParams(search.replace(/^\?/, ""));
}

/** 정수 — 범위를 벗어나거나 숫자가 아니면 null (계산기가 기본값을 유지한다) */
export function paramInt(params: URLSearchParams, key: string, min = -Infinity, max = Infinity): number | null {
  const raw = params.get(key);
  if (!raw) return null;
  const n = Number(raw.replace(/[^0-9]/g, ""));
  if (!Number.isFinite(n) || !Number.isInteger(n)) return null;
  if (n < min || n > max) return null;
  return n;
}

/** 목록에 있는 값만 (예: age=youth). 첫 값 하나만 본다 */
export function paramEnum<T extends string>(params: URLSearchParams, key: string, allowed: readonly T[]): T | null {
  const raw = (params.get(key) ?? "").trim();
  if (!raw) return null;
  const hit = allowed.find((v) => v.toLowerCase() === raw.toLowerCase());
  return hit ?? null;
}

/** 참·거짓 — 1·true·y·yes·on 을 참으로, 0·false·n·no·off 를 거짓으로. 모르는 값은 null */
export function paramBool(params: URLSearchParams, key: string): boolean | null {
  const raw = (params.get(key) ?? "").trim().toLowerCase();
  if (!raw) return null;
  if (["1", "true", "y", "yes", "on", "t"].includes(raw)) return true;
  if (["0", "false", "n", "no", "off", "f"].includes(raw)) return false;
  return null;
}

/** 쉼표 목록 — allowed 에 있는 값만 남긴다 (예: conditions=noHome,newlywed) */
export function paramList<T extends string>(params: URLSearchParams, key: string, allowed: readonly T[]): T[] {
  const raw = params.get(key);
  if (!raw) return [];
  return raw
    .split(/[,·|]/)
    .map((v) => v.trim().toLowerCase())
    .map((v) => allowed.find((a) => a.toLowerCase() === v))
    .filter((v): v is T => Boolean(v));
}

/** 날짜 — 2026-03-01 · 2026.3.1 · 20260301 을 YYYY-MM-DD 로 맞춘다. 달력에 없는 날짜는 null */
export function paramDate(params: URLSearchParams, key: string): string | null {
  const raw = (params.get(key) ?? "").trim();
  if (!raw) return null;
  const m = /^(\d{4})[-./]?(\d{1,2})[-./]?(\d{1,2})$/.exec(raw);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * 금액 — 원 단위와 만 원 단위를 모두 읽는다.
 *
 *  - `2억`·`450만`·`1억2,000만` 처럼 단위를 붙이면 그대로 쓴다.
 *  - 숫자만 있으면 **10만 원 이상은 원 단위, 그 아래는 만 원 단위**로 본다.
 *      `monthly=300` → 300만 원, `monthly=3000000` → 300만 원, `deposit=20000` → 2억 원
 *    (월급·보증금·재산처럼 만 원 단위로 말하는 값이 대부분이라 이 규칙이 자연스럽다)
 *  - `unit="won"` 이면 숫자를 항상 원으로 본다 — 건강보험료처럼 작은 금액(50,000원)을 만 원으로
 *    잘못 읽지 않게 하는 계산기별 지정이다.
 */
export function paramMoney(
  params: URLSearchParams,
  key: string,
  unit: "auto" | "won" = "auto"
): number | null {
  const raw = (params.get(key) ?? "").trim();
  if (!raw) return null;
  const cleaned = raw.replace(/[,\s원₩]/g, "");
  if (!cleaned) return null;

  // 1억2,000만 처럼 억·만이 섞인 표기
  const mixed = /^(?:(\d+(?:\.\d+)?)억)?(?:(\d+(?:\.\d+)?)만)?$/.exec(cleaned);
  if (mixed && (mixed[1] || mixed[2])) {
    const eok = mixed[1] ? Number(mixed[1]) * 100_000_000 : 0;
    const man = mixed[2] ? Number(mixed[2]) * 10_000 : 0;
    const n = Math.round(eok + man);
    return n > 0 ? n : null;
  }

  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (unit === "won") return Math.round(n);
  // 숫자만 있으면 10만 미만은 만 원 단위
  return Math.round(n < 100_000 ? n * 10_000 : n);
}

/** 화면 입력칸과 같은 모양(3,000,000)으로 바꾼다 */
export function formatMoneyInput(n: number | null): string {
  return n && n > 0 ? Math.round(n).toLocaleString("ko-KR") : "";
}
