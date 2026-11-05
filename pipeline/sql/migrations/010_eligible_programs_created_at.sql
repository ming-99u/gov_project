-- ============================================================
-- 010_eligible_programs_created_at.sql
-- eligible_programs 가 created_at 을 돌려주도록 — 새 지원 알림의 '최근 3일' 판정에 필요.
-- (없어서 크론의 신규 필터가 모든 후보를 통과시키고 있었음)
-- 반환 열이 바뀌므로 DROP 후 다시 만든다. 본문 조건은 그대로.
-- ============================================================

DROP FUNCTION IF EXISTS eligible_programs(numeric, integer, integer, text, text[], integer);

CREATE FUNCTION eligible_programs(
  p_income_ratio numeric DEFAULT NULL, p_age integer DEFAULT NULL, p_household integer DEFAULT 1,
  p_region text DEFAULT NULL, p_conditions text[] DEFAULT '{}', p_limit integer DEFAULT 60)
RETURNS TABLE(id text, name text, category text, target text, amount text, apply_method text, deadline text,
  url text, slug text, region text, district text, created_at timestamptz,
  elig_income_max numeric, elig_income_min numeric, elig_age_min integer, elig_age_max integer,
  elig_household_min integer, elig_household_max integer, elig_regions text[], elig_requires text[],
  elig_excludes text[], elig_confidence text, elig_basis text)
LANGUAGE sql STABLE
SET search_path = public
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

REVOKE EXECUTE ON FUNCTION eligible_programs(numeric, integer, integer, text, text[], integer) FROM PUBLIC, anon, authenticated;
