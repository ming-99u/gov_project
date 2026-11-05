/**
 * Supabase 서버 클라이언트
 *
 * service_role 키를 사용하므로 **서버(라우트 핸들러·서버 컴포넌트)에서만** 임포트해야 합니다.
 * 클라이언트 컴포넌트에서 임포트하면 키가 번들에 포함됩니다.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let _client: SupabaseClient | null = null;

export function db(): SupabaseClient {
  if (_client) return _client;

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) {
    throw new Error("SUPABASE_URL / SUPABASE_SERVICE_KEY 환경변수가 설정되지 않았습니다");
  }

  _client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      // DB가 느려졌을 때 90초씩 매달려 있지 않도록 상한을 둔다.
      // 사용자를 기다리게 하는 대신 빨리 실패하고 다시 시도하게 하는 편이 낫다.
      //
      // cache: "no-store" — Next.js 14 는 서버의 fetch 결과를 기본으로 Data Cache 에 무기한
      // 저장한다(revalidate 31536000 으로 저장되는 것을 확인). 그대로 두면 새 지원사업이
      // 통계·사이트맵·llms.txt 에 반영되지 않는다. 페이지 단위 캐시는 각 페이지의 revalidate 와
      // 응답 Cache-Control 로 따로 관리한다.
      fetch: (input, init) =>
        fetch(input, { ...init, cache: "no-store", signal: AbortSignal.timeout(DB_TIMEOUT_MS) }),
    },
  });
  return _client;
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
