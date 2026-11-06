-- 015: refine_rules — 2차 가공 규칙을 DB 에서 관리 (로컬 파일 의존 제거)
-- 한 행 = 한 버전. is_current 가 TRUE 인 행이 지금 규칙. 수정은 새 행 INSERT + 이전 행 is_current=FALSE (이력 보존).
CREATE TABLE IF NOT EXISTS refine_rules (
  id          BIGSERIAL PRIMARY KEY,
  body        TEXT        NOT NULL,
  version     TEXT        NOT NULL,            -- 내용 해시 앞 8자리 (파일 방식과 같은 규칙)
  note        TEXT,                            -- 무엇을 왜 바꿨는지
  is_current  BOOLEAN     NOT NULL DEFAULT TRUE,
  created_by  TEXT,                            -- mcp | web | migration
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_refine_rules_current ON refine_rules(is_current) WHERE is_current;
ALTER TABLE refine_rules ENABLE ROW LEVEL SECURITY;  -- service_role 만 (MCP·웹 서버 모두 service key)
COMMENT ON TABLE refine_rules IS '2차 가공 규칙 본문 — gov-data MCP 와 웹 관리 화면이 읽고 쓴다. docs/refine-rules.md 는 참고 사본';
