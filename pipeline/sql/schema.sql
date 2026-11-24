-- ============================================================
-- Supabase 스키마 — 복지알리미 파이프라인
-- Supabase SQL Editor에서 순서대로 실행하세요.
-- ============================================================

-- 1) pgvector 확장 활성화
CREATE EXTENSION IF NOT EXISTS vector;

-- ============================================================
-- 2) 테이블 생성
-- ============================================================

-- 지원사업 (programs)
CREATE TABLE IF NOT EXISTS programs (
  id             TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name           TEXT NOT NULL,
  category       TEXT,
  target         TEXT,
  amount         TEXT,
  apply_method   TEXT,
  deadline       TEXT,
  url            TEXT,
  content_html   TEXT,
  status         TEXT DEFAULT 'draft',   -- draft | published | error | expired(마감 정리가 내림·비노출, migrations/023)
  registered_at  TEXT,
  collected_at   TEXT,
  region         TEXT,
  district       TEXT,
  source         TEXT,
  source_id      TEXT,
  summary        TEXT,
  provider_name  TEXT,
  managing_agency TEXT,
  contact        TEXT,
  benefit_type   TEXT,
  eligibility_text TEXT,
  application_start DATE,
  application_end DATE,
  source_updated_at DATE,
  slug           TEXT,
  embedding      vector(384),             -- paraphrase-multilingual-MiniLM-L12-v2
  -- 상세 페이지 인터랙티브 칸 (migrations/022_detail_blocks.sql). 웹은 없으면 guide·원문으로 대체한다
  pitfalls         JSONB,                -- 함정·탈락 사유 TOP 3 [{title, detail}]
  year_changes     JSONB,                -- 전년 대비 바뀐 기준 [{item, before, after, note?}]
  self_check_items JSONB,                -- 자가진단 문항 (예/아니오)
  checklist_docs   JSONB,                -- 서류 준비 체크리스트
  created_at     TIMESTAMPTZ DEFAULT NOW(),
  -- 마감 정리가 글을 내린 시각(소프트 딜리트). status='expired' 와 함께 쓰고, 유예(기본 30일)가 지나면 영구 삭제
  deleted_at     TIMESTAMPTZ                -- migrations/023_soft_delete_expired.sql
);

-- 블로그포스트 (blog_posts)
CREATE TABLE IF NOT EXISTS blog_posts (
  id               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  title            TEXT,
  slug             TEXT,
  content_html     TEXT,
  meta_description TEXT,
  category         TEXT,
  amount           TEXT,
  target           TEXT,
  url              TEXT,
  status           TEXT DEFAULT 'ready',  -- ready | published | publish_error
  blogger_url      TEXT,
  program_id       TEXT REFERENCES programs(id),
  published_at     TEXT,
  created_at       TIMESTAMPTZ DEFAULT NOW()
);

-- Members (웹 인증 + 알림 수신자)
CREATE TABLE IF NOT EXISTS members (
  id              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name            TEXT,
  email           TEXT UNIQUE,
  phone           TEXT,
  password_hash   TEXT,                      -- bcrypt, 소셜 전용 계정은 NULL
  active          BOOLEAN DEFAULT TRUE,
  social_provider TEXT DEFAULT 'email',      -- email | google
  social_id       TEXT,
  last_login_at   TEXT,
  email_notify    BOOLEAN DEFAULT TRUE,
  sms_notify      BOOLEAN DEFAULT FALSE,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- AlertSettings
CREATE TABLE IF NOT EXISTS alert_settings (
  id               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  member_id        TEXT REFERENCES members(id),
  category_filter  TEXT[] DEFAULT '{}',   -- 배열: ['육아','출산']
  keyword_filter   TEXT,                  -- 콤마 구분 문자열
  min_amount       INTEGER DEFAULT 0,
  email_receive    BOOLEAN DEFAULT TRUE,
  sms_receive      BOOLEAN DEFAULT FALSE,
  active           BOOLEAN DEFAULT TRUE,
  last_notified_at TEXT,
  created_at       TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- 3) 벡터 유사도 검색 함수 (코사인 유사도)
-- ============================================================
-- 반환 타입 변경 시 DROP 후 재생성 필요
DROP FUNCTION IF EXISTS match_programs(vector, integer);
DROP FUNCTION IF EXISTS match_programs(vector, integer, float);

CREATE OR REPLACE FUNCTION match_programs(
  query_embedding  vector(384),
  match_count      INT     DEFAULT 10,
  match_threshold  FLOAT   DEFAULT 0.0
)
RETURNS TABLE (
  id           TEXT,
  name         TEXT,
  category     TEXT,
  target       TEXT,
  amount       TEXT,
  url          TEXT,
  deadline     TEXT,
  region       TEXT,
  district     TEXT,
  apply_method TEXT,
  similarity   FLOAT
)
LANGUAGE SQL STABLE
AS $$
  SELECT
    id,
    name,
    category,
    target,
    amount,
    url,
    deadline,
    region,
    district,
    apply_method,
    1 - (embedding <=> query_embedding) AS similarity
  FROM programs
  WHERE embedding IS NOT NULL
    AND 1 - (embedding <=> query_embedding) >= match_threshold
  ORDER BY embedding <=> query_embedding
  LIMIT match_count;
$$;

-- ============================================================
-- 4) 인덱스 (검색 성능)
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_programs_status    ON programs(status);
CREATE INDEX IF NOT EXISTS idx_programs_soft_deleted ON programs(deleted_at) WHERE status = 'expired';
CREATE INDEX IF NOT EXISTS idx_programs_source    ON programs(source);
CREATE UNIQUE INDEX IF NOT EXISTS idx_programs_source_identity ON programs(source, source_id);
CREATE INDEX IF NOT EXISTS idx_blog_posts_status  ON blog_posts(status);
CREATE INDEX IF NOT EXISTS idx_blog_posts_date    ON blog_posts(published_at);
CREATE INDEX IF NOT EXISTS idx_alert_active       ON alert_settings(active);

-- pgvector IVFFlat 인덱스 (레코드 1000건 이상 쌓인 후 생성 권장)
-- CREATE INDEX idx_programs_embedding
--   ON programs USING ivfflat (embedding vector_cosine_ops)
--   WITH (lists = 100);

-- ============================================================
-- 5) 큐레이션 페이지 (migrations/020_curated_pages.sql)
--    /guide · /compare 본문과 계산기 법정 수치(kind='calc_rule')를 DB 에서 읽고 갱신한다.
--    웹은 비어 있으면 정적 데이터(기본값)로 돌아간다.
-- ============================================================
CREATE TABLE IF NOT EXISTS curated_pages (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind                  TEXT NOT NULL CHECK (kind IN ('guide', 'compare', 'calc_rule')),
  slug                  TEXT NOT NULL,
  title                 TEXT NOT NULL,
  short                 TEXT,
  description           TEXT,
  keywords              TEXT[] NOT NULL DEFAULT '{}',
  payload               JSONB NOT NULL DEFAULT '{}'::jsonb,
  linked_program_slugs  TEXT[] NOT NULL DEFAULT '{}',
  category_tags         TEXT[] NOT NULL DEFAULT '{}',
  source_urls           TEXT[] NOT NULL DEFAULT '{}',
  verified_at           DATE,
  status                TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'draft', 'archived')),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT curated_pages_kind_slug_key UNIQUE (kind, slug)
);

CREATE INDEX IF NOT EXISTS idx_curated_pages_kind_status ON curated_pages (kind, status);
CREATE INDEX IF NOT EXISTS idx_curated_pages_verified ON curated_pages (verified_at ASC NULLS FIRST);
