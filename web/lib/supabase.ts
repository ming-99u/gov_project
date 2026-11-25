/**
 * Supabase 서버 클라이언트
 *
 * service_role 키를 사용하므로 **서버(라우트 핸들러·서버 컴포넌트)에서만** 임포트해야 합니다.
 * 클라이언트 컴포넌트에서 임포트하면 키가 번들에 포함됩니다.
 */
// supabase-js 대신 DB(PostgREST) 부분만 쓴다 — 인증·실시간·스토리지는 안 써서 Worker 번들만 키웠다.
import { PostgrestClient } from "@supabase/postgrest-js";

type SupabaseClient = PostgrestClient;

let _client: SupabaseClient | null = null;
let _publicClient: SupabaseClient | null = null;

/**
 * 공개 데이터(지원사업 목록·상세·통계) 캐시 시간(초).
 *
 * 2026-11-26: 300 → 1800. 상세 페이지(`app/post/[slug]/page.tsx`)가 `revalidate = 1800` 을 선언해도
 * 여기 fetch TTL 이 300 이면 OpenNext 가 페이지 캐시 TTL 을 더 짧은 fetch 쪽(300초)으로 잡아
 * `Cache-Control: s-maxage=300` · `x-nextjs-stale-time: 300` 으로 내려갔다(운영 실측).
 * 상세 재생성이 5분마다 필요해져 무료 플랜 CPU 10ms 안에서 STALE 고정·503 이 되풀이되던 원인이라
 * 상세 revalidate 와 같은 30분으로 맞춘다. 공고 데이터는 하루 한 번(07:30 수집) 갱신되므로 내용 지연은 없다.
 * 화면 쪽 주기는 라우트의 `export const revalidate`(목록·커뮤니티·계산기 300, 사이트맵 900)가 그대로 정한다.
 */
export const PUBLIC_REVALIDATE = 1800;

function create(cacheInit: RequestInit & { next?: { revalidate?: number; tags?: string[] } }): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) {
    throw new Error("SUPABASE_URL / SUPABASE_SERVICE_KEY 환경변수가 설정되지 않았습니다");
  }
  // supabase-js 와 같은 헤더 — apikey 와 Bearer 둘 다
  return new PostgrestClient(new URL("rest/v1", url.endsWith("/") ? url : `${url}/`).href, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
    // DB가 느려졌을 때 90초씩 매달려 있지 않도록 상한을 둔다.
    fetch: (input, init) => fetch(input, { ...init, ...cacheInit, signal: AbortSignal.timeout(DB_TIMEOUT_MS) }),
  });
}

/**
 * 기본 클라이언트 — 캐시 없음. 회원·프로필·알림처럼 개인 데이터와 쓰기는 이것만 쓴다.
 *
 * Next.js 14 는 서버 fetch 결과를 기본으로 Data Cache 에 무기한 저장하므로 no-store 를 꼭 준다.
 */
export function db(): SupabaseClient {
  if (!_client) _client = create({ cache: "no-store" });
  return _client;
}

/**
 * 공개 데이터 전용 — Next.js Data Cache 에 PUBLIC_REVALIDATE 초 동안 저장.
 * 지원사업 목록·상세·통계·사이트맵처럼 누가 봐도 같은 읽기에만 쓴다. 개인 데이터에 쓰면 안 된다.
 * 덕분에 상세·분야 페이지를 캐시 페이지(ISR)로 만들 수 있다.
 */
export function publicDb(): SupabaseClient {
  if (!_publicClient) _publicClient = create({ next: { revalidate: PUBLIC_REVALIDATE, tags: ["programs"] } });
  return _publicClient;
}

/** Supabase 요청 상한 (ms) */
export const DB_TIMEOUT_MS = 8000;

/** 타임아웃으로 끊긴 요청인지 — 사용자에게 다른 문구를 보여주기 위해 */
export function isTimeout(err: unknown): boolean {
  const name = (err as { name?: string })?.name;
  const msg = String((err as { message?: string })?.message ?? "");
  return name === "TimeoutError" || name === "AbortError" || msg.includes("aborted");
}

/**
 * ilike 패턴에 들어갈 사용자 입력을 정리합니다.
 * PostgREST의 or() 필터는 콤마·괄호로 구문을 나누므로 해당 문자를 제거합니다.
 */
export function sanitizeSearchTerm(value: string): string {
  return value.replace(/[,()"\\%]/g, "").trim().slice(0, 100);
}
