-- ============================================================
-- 001_web_supabase.sql
-- 웹(Next.js)의 Airtable → Supabase 전환에 필요한 스키마 보강
-- Supabase SQL Editor에서 1회 실행하세요.
-- ============================================================

-- 1) members — 웹 인증에 필요한 컬럼 추가
--    (기존 파이프라인은 알림 발송만 해서 이 컬럼들이 없었습니다)
ALTER TABLE members ADD COLUMN IF NOT EXISTS password_hash   TEXT;
ALTER TABLE members ADD COLUMN IF NOT EXISTS active          BOOLEAN DEFAULT TRUE;
ALTER TABLE members ADD COLUMN IF NOT EXISTS social_provider TEXT DEFAULT 'email';
ALTER TABLE members ADD COLUMN IF NOT EXISTS social_id       TEXT;
ALTER TABLE members ADD COLUMN IF NOT EXISTS last_login_at   TEXT;

CREATE INDEX IF NOT EXISTS idx_members_email ON members(email);

-- 2) alert_settings — 회원당 1건 보장 (웹의 upsert 로직 전제)
CREATE UNIQUE INDEX IF NOT EXISTS idx_alert_member_unique
  ON alert_settings(member_id);

-- 3) 통계 집계 RPC — /api/stats 가 전체 스캔 대신 이걸 호출합니다
DROP FUNCTION IF EXISTS program_stats();

CREATE OR REPLACE FUNCTION program_stats()
RETURNS TABLE (category TEXT, region TEXT, cnt BIGINT)
LANGUAGE SQL STABLE
AS $$
  SELECT
    p.category,
    p.region,
    COUNT(*)::BIGINT AS cnt
  FROM programs p
  WHERE p.status IN ('draft', 'published')
  GROUP BY p.category, p.region;
$$;

-- 4) 목록 조회 성능
CREATE INDEX IF NOT EXISTS idx_programs_slug       ON programs(slug);
CREATE INDEX IF NOT EXISTS idx_programs_category   ON programs(category);
CREATE INDEX IF NOT EXISTS idx_programs_region     ON programs(region);
CREATE INDEX IF NOT EXISTS idx_programs_created_at ON programs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_blog_posts_slug     ON blog_posts(slug);

-- ============================================================
-- 참고: RLS
-- 웹은 서버(라우트 핸들러)에서 service_role 키로만 접근하므로
-- RLS를 켜도 동작에는 영향이 없습니다. 브라우저에서 anon 키로
-- 직접 접근할 계획이 생기면 그때 정책을 작성하세요.
-- ============================================================
