-- ============================================================
-- 002_eligibility.sql
-- 자격 매칭 엔진 — programs 구조화 요건 + 사용자 프로필
-- Supabase SQL Editor에서 1회 실행하세요.
-- ============================================================

-- 1) programs — 원문에서 추출한 구조화 자격 요건
--    자유 텍스트인 target 을 파이프라인이 파싱해 여기에 채웁니다.
ALTER TABLE programs ADD COLUMN IF NOT EXISTS elig_income_max   NUMERIC;   -- 중위소득 대비 % 상한
ALTER TABLE programs ADD COLUMN IF NOT EXISTS elig_income_min   NUMERIC;
ALTER TABLE programs ADD COLUMN IF NOT EXISTS elig_age_min      INTEGER;   -- 만 나이
ALTER TABLE programs ADD COLUMN IF NOT EXISTS elig_age_max      INTEGER;
ALTER TABLE programs ADD COLUMN IF NOT EXISTS elig_household_min INTEGER;
ALTER TABLE programs ADD COLUMN IF NOT EXISTS elig_household_max INTEGER;
ALTER TABLE programs ADD COLUMN IF NOT EXISTS elig_regions      TEXT[];    -- 시도 약칭, NULL=전국
ALTER TABLE programs ADD COLUMN IF NOT EXISTS elig_requires     TEXT[] DEFAULT '{}';
ALTER TABLE programs ADD COLUMN IF NOT EXISTS elig_excludes     TEXT[] DEFAULT '{}';
ALTER TABLE programs ADD COLUMN IF NOT EXISTS elig_confidence   TEXT;      -- high | medium | low
ALTER TABLE programs ADD COLUMN IF NOT EXISTS elig_basis        TEXT;      -- 근거 원문 조각
ALTER TABLE programs ADD COLUMN IF NOT EXISTS elig_extracted_at TIMESTAMPTZ;

-- 미추출 레코드만 빠르게 찾기 위한 부분 인덱스
CREATE INDEX IF NOT EXISTS idx_programs_elig_pending
  ON programs(id) WHERE elig_extracted_at IS NULL;

-- 조건 배열 검색 (GIN)
CREATE INDEX IF NOT EXISTS idx_programs_elig_requires ON programs USING GIN (elig_requires);
CREATE INDEX IF NOT EXISTS idx_programs_elig_regions  ON programs USING GIN (elig_regions);

-- 소득 상한으로 먼저 걸러내는 경우가 많다
CREATE INDEX IF NOT EXISTS idx_programs_elig_income ON programs(elig_income_max);

-- 2) user_profiles — 회원이 저장한 자격 조건
--    이 값으로 개인화 피드와 알림 대상을 결정합니다.
CREATE TABLE IF NOT EXISTS user_profiles (
  member_id       TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  household_size  INTEGER DEFAULT 1,
  birth_year      INTEGER,              -- 나이 대신 출생연도를 저장해 해가 바뀌어도 유효
  monthly_income  INTEGER,              -- 원. NULL = 미입력
  region          TEXT,                 -- 시도 약칭
  district        TEXT,
  conditions      TEXT[] DEFAULT '{}',
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);

-- 3) 알림 발송 이력 — 같은 사업을 두 번 보내지 않기 위해
CREATE TABLE IF NOT EXISTS notification_log (
  id          BIGSERIAL PRIMARY KEY,
  member_id   TEXT REFERENCES members(id) ON DELETE CASCADE,
  program_id  TEXT REFERENCES programs(id) ON DELETE CASCADE,
  channel     TEXT,                     -- email | push
  sent_at     TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_notification_unique
  ON notification_log(member_id, program_id, channel);

-- 4) 웹푸시 구독 정보
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id          TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  member_id   TEXT REFERENCES members(id) ON DELETE CASCADE,
  endpoint    TEXT NOT NULL UNIQUE,
  p256dh      TEXT NOT NULL,
  auth        TEXT NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_push_member ON push_subscriptions(member_id);

-- 5) 추출 진행 현황 조회용 뷰
CREATE OR REPLACE VIEW eligibility_coverage AS
SELECT
  COUNT(*)                                             AS total,
  COUNT(elig_extracted_at)                             AS extracted,
  COUNT(*) FILTER (WHERE elig_confidence = 'high')     AS high,
  COUNT(*) FILTER (WHERE elig_confidence = 'medium')   AS medium,
  COUNT(*) FILTER (WHERE elig_confidence = 'low')      AS low,
  COUNT(*) FILTER (WHERE elig_income_max IS NOT NULL)  AS with_income,
  COUNT(*) FILTER (WHERE elig_age_min IS NOT NULL
                      OR elig_age_max IS NOT NULL)     AS with_age
FROM programs;

-- ============================================================
-- 6) 프로필 기반 후보 조회 RPC
--    하드 필터는 SQL에서 걸러내고, "왜 해당하는지"의 설명은
--    앱(lib/eligibility.ts)이 만든다. 수백 건을 통째로 내려받지 않기 위함.
--    요건이 NULL(추출 실패)인 사업은 배제하지 않고 후보에 남긴다.
-- ============================================================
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
  region TEXT, district TEXT,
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
    p.region, p.district,
    p.elig_income_max, p.elig_income_min,
    p.elig_age_min, p.elig_age_max,
    p.elig_household_min, p.elig_household_max,
    p.elig_regions, p.elig_requires, p.elig_excludes,
    p.elig_confidence, p.elig_basis
  FROM programs p
  WHERE p.status IN ('draft', 'published')
    -- 소득: 요건이 없거나, 사용자가 입력하지 않았거나, 범위 안이면 통과
    AND (p.elig_income_max IS NULL OR p_income_ratio IS NULL OR p_income_ratio <= p.elig_income_max)
    AND (p.elig_income_min IS NULL OR p_income_ratio IS NULL OR p_income_ratio >= p.elig_income_min)
    -- 연령
    AND (p.elig_age_min IS NULL OR p_age IS NULL OR p_age >= p.elig_age_min)
    AND (p.elig_age_max IS NULL OR p_age IS NULL OR p_age <= p.elig_age_max)
    -- 가구원 수
    AND (p.elig_household_min IS NULL OR p_household >= p.elig_household_min)
    AND (p.elig_household_max IS NULL OR p_household <= p.elig_household_max)
    -- 지역
    AND (p.elig_regions IS NULL OR p_region IS NULL OR p_region = ANY(p.elig_regions))
    -- 필수 조건을 모두 갖췄는지 (elig_requires ⊆ p_conditions)
    AND (p.elig_requires IS NULL OR p.elig_requires = '{}' OR p.elig_requires <@ p_conditions)
    -- 제외 조건과 겹치지 않는지
    AND NOT (COALESCE(p.elig_excludes, '{}') && p_conditions)
  ORDER BY
    CASE p.elig_confidence WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
    p.created_at DESC
  LIMIT p_limit;
$$;
