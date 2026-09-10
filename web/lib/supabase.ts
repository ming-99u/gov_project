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
  });
  return _client;
}

/**
 * ilike 패턴에 들어갈 사용자 입력을 정리합니다.
 * PostgREST의 or() 필터는 콤마·괄호로 구문을 나누므로 해당 문자를 제거합니다.
 */
export function sanitizeSearchTerm(value: string): string {
  return value.replace(/[,()"\\%]/g, "").trim().slice(0, 100);
}
