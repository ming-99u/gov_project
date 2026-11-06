-- 012: 상세 응답 원본 보관 + 지원사업 변경 이력
-- 추가만 한다 (기존 데이터·코드 영향 없음).

-- 1) program_staging.raw_detail — 출처 상세 API 응답 원본.
--    raw 는 목록 항목뿐이라, 상세 필드를 새로 쓰려면 전부 다시 호출해야 했다.
ALTER TABLE program_staging ADD COLUMN IF NOT EXISTS raw_detail JSONB;
COMMENT ON COLUMN program_staging.raw_detail IS '출처 상세 API 응답 원본 (복지로 상세, 정부24 상세·지원조건)';

-- 2) program_changes — publish 때 원문이 바뀌면 바뀐 칸의 전후를 남긴다 (상세 페이지 '바뀐 내용')
CREATE TABLE IF NOT EXISTS program_changes (
  id          BIGSERIAL PRIMARY KEY,
  program_id  TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  field       TEXT NOT NULL,          -- amount | target | deadline | apply_method
  before      TEXT,
  after       TEXT,
  changed_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_program_changes_program ON program_changes(program_id, changed_at DESC);
ALTER TABLE program_changes ENABLE ROW LEVEL SECURITY;  -- service_role 만 (웹·MCP 모두 service key 사용)
COMMENT ON TABLE program_changes IS '지원사업 원문 변경 이력 — gov-data publish 가 기록';
