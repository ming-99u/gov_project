-- ============================================================
-- 028_elig_needs_check.sql
-- 공고문에만 적힌 자격 요건(elig_needs_check) — /me 가 '조건 충족'을 잘못 말하지 않게.
--
-- 왜 필요한가:
--   규칙 10항의 자격 칸은 숫자(나이·중위소득 %)·시도 약칭·17개 조건 키로만 표현된다.
--   "탈모증 진단", "IQ 71~84", "가족돌봄 대상", "순자산 3억 원 이하" 같은 요건은 담을 그릇이 없어
--   버려졌고, 그 버려진 요건이 있는 사업도 남은 칸 하나만 맞으면 '조건 충족'으로 올라왔다.
--
-- 이 칸은 그런 요건을 **원문 문구 그대로** 적어 둔다. 값이 있으면 웹(lib/eligibility.ts)이
--   verdict 상한을 '확인 필요'로 막고 카드에 문구를 그대로 보여 준다.
--
-- 반환 열이 늘어나는 RPC 는 CREATE OR REPLACE 로 못 바꾼다(DROP 후 재생성).
-- 028 을 아직 실행하지 않은 DB 에서도 웹·파이프라인은 그대로 돈다 —
--   웹(app/api/match)은 컬럼이 없다는 응답을 받으면 이 칸만 빼고 다시 읽고,
--   파이프라인(mcp/gov_data store)은 없는 컬럼만 빼고 저장한다.
-- ============================================================

ALTER TABLE programs ADD COLUMN IF NOT EXISTS elig_needs_check TEXT[];

COMMENT ON COLUMN programs.elig_needs_check IS
  '공고문에만 적혀 자동 판정이 불가능한 자격 요건 (원문 문구). 비어 있지 않으면 /me 는 확인 필요로만 보여 준다';

-- eligible_programs — 반환 열에 elig_needs_check 추가. 본문 조건은 010 과 같다.
DROP FUNCTION IF EXISTS eligible_programs(numeric, integer, integer, text, text[], integer);

CREATE FUNCTION eligible_programs(
  p_income_ratio numeric DEFAULT NULL, p_age integer DEFAULT NULL, p_household integer DEFAULT 1,
  p_region text DEFAULT NULL, p_conditions text[] DEFAULT '{}', p_limit integer DEFAULT 60)
RETURNS TABLE(id text, name text, category text, target text, amount text, apply_method text, deadline text,
  url text, slug text, region text, district text, created_at timestamptz,
  elig_income_max numeric, elig_income_min numeric, elig_age_min integer, elig_age_max integer,
  elig_household_min integer, elig_household_max integer, elig_regions text[], elig_requires text[],
  elig_excludes text[], elig_needs_check text[], elig_confidence text, elig_basis text)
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
    p.elig_regions, p.elig_requires, p.elig_excludes, p.elig_needs_check,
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

-- 커버리지 점검용 — 어느 사업이 '공고문 확인' 요건을 가졌는지 한눈에 (선택)
CREATE OR REPLACE VIEW eligibility_needs_check_coverage AS
SELECT
  count(*)                                                   AS programs_total,
  count(*) FILTER (WHERE COALESCE(array_length(elig_needs_check, 1), 0) > 0) AS programs_with_needs_check,
  count(*) FILTER (WHERE elig_confidence IS NULL)            AS programs_without_eligibility
FROM programs
WHERE status IN ('draft', 'published');
