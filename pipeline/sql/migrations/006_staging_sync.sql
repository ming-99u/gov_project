-- gov-data MCP: staging + 수집 상태. 여러 번 실행해도 안전.
-- 선행: 005_program_sources.sql

CREATE TABLE IF NOT EXISTS program_staging (
  source          TEXT NOT NULL,
  source_id       TEXT NOT NULL,
  normalized      JSONB NOT NULL,            -- 1차 가공 결과 (NormalizedProgram)
  raw             JSONB,                     -- 출처 원본 목록 항목
  refined         JSONB,                     -- 2차 가공 결과 (Claude)
  stage           TEXT NOT NULL DEFAULT 'normalized',
                  -- pending_detail | normalized | filtered | refined | published | error
  recruit_status  TEXT,                      -- open | always | upcoming | closed | unknown
  item_date       DATE,                      -- 증분 기준일 (수정일/등록일)
  content_hash    TEXT NOT NULL,
  error           TEXT,
  collected_at    TIMESTAMPTZ DEFAULT NOW(),
  refined_at      TIMESTAMPTZ,
  published_at    TIMESTAMPTZ,
  PRIMARY KEY (source, source_id)
);
CREATE INDEX IF NOT EXISTS idx_staging_stage ON program_staging(stage, source);

CREATE TABLE IF NOT EXISTS sync_state (
  source        TEXT PRIMARY KEY,
  last_success  TIMESTAMPTZ,
  last_since    DATE,
  last_error    TEXT,
  updated_at    TIMESTAMPTZ DEFAULT NOW()
);

-- service_role 만 접근 (anon/authenticated 차단)
ALTER TABLE program_staging ENABLE ROW LEVEL SECURITY;
ALTER TABLE sync_state      ENABLE ROW LEVEL SECURITY;

-- 기존 수동/구 파이프라인 데이터에 source_id 채우기 (MCP upsert 와 중복 방지)
UPDATE programs
   SET source_id = substring(url from 'pbancSn=([0-9]+)')
 WHERE source = 'kstartup' AND source_id IS NULL AND url ~ 'pbancSn=[0-9]+';

UPDATE programs
   SET source = 'bokjiro_national',
       source_id = substring(url from 'wlfareInfoId=(WLF[0-9]+)')
 WHERE source = 'bokjiro' AND source_id IS NULL AND url ~ 'wlfareInfoId=WLF[0-9]+';
