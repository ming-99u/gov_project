-- ============================================================
-- 003_notify.sql
-- 알림 발송에 필요한 보정
-- Supabase SQL Editor에서 1회 실행하세요. (002 이후)
-- ============================================================

-- eligible_programs 가 created_at 을 돌려주지 않아
-- "최근 N일 신규" 판정을 할 수 없었습니다. 반환 컬럼에 추가합니다.
DROP FUNCTION IF EXISTS eligible_programs(NUMERIC, INTEGER, INTEGER, TEXT, TEXT[], INTEGER);

CREATE OR REPLACE FUNCTION eligible_programs(
  p_income_ratio NUMERIC  DEFAULT NULL,
  p_age          INTEGER  DEFAULT NULL,
  p_household    INTEGER  DEFAULT 1,
  p_region       TEXT     DEFAULT NULL,
  p_conditions   TEXT[]   DEFAULT '{}',
  p_limit        INTEGER  DEFAULT 60
)
RETURNS TABLE (
  id TEXT, name TEXT, category TEXT, target TEXT, amount TEXT,
  apply_method TEXT, deadline TEXT, url TEXT, slug TEXT,
  region TEXT, district TEXT, created_at TIMESTAMPTZ,
  elig_income_max NUMERIC, elig_income_min NUMERIC,
  elig_age_min INTEGER, elig_age_max INTEGER,
  elig_household_min INTEGER, elig_household_max INTEGER,
  elig_regions TEXT[], elig_requires TEXT[], elig_excludes TEXT[],
  elig_confidence TEXT, elig_basis TEXT
)
LANGUAGE SQL STABLE
AS $$
  SELECT
    p.id, p.name, p.category, p.target, p.amount,
    p.apply_method, p.deadline, p.url, p.slug,
    p.region, p.district, p.created_at,
    p.elig_income_max, p.elig_income_min,
    p.elig_age_min, p.elig_age_max,
    p.elig_household_min, p.elig_household_max,
    p.elig_regions, p.elig_requires, p.elig_excludes,
    p.elig_confidence, p.elig_basis
  FROM programs p
  WHERE p.status IN ('draft', 'published')
    AND (p.elig_income_max IS NULL OR p_income_ratio IS NULL OR p_income_ratio <= p.elig_income_max)
    AND (p.elig_income_min IS NULL OR p_income_ratio IS NULL OR p_income_ratio >= p.elig_income_min)
    AND (p.elig_age_min IS NULL OR p_age IS NULL OR p_age >= p.elig_age_min)
    AND (p.elig_age_max IS NULL OR p_age IS NULL OR p_age <= p.elig_age_max)
    AND (p.elig_household_min IS NULL OR p_household >= p.elig_household_min)
    AND (p.elig_household_max IS NULL OR p_household <= p.elig_household_max)
    AND (p.elig_regions IS NULL OR p_region IS NULL OR p_region = ANY(p.elig_regions))
    AND (p.elig_requires IS NULL OR p.elig_requires = '{}' OR p.elig_requires <@ p_conditions)
    AND NOT (COALESCE(p.elig_excludes, '{}') && p_conditions)
  ORDER BY
    CASE p.elig_confidence WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
    p.created_at DESC
  LIMIT p_limit;
$$;

-- 알림 발송 대상 조회 성능
CREATE INDEX IF NOT EXISTS idx_programs_created_at_desc ON programs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notification_member ON notification_log(member_id, channel);
