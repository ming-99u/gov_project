-- 013: programs.views — 출처 조회수(정부24 '조회수'). 리필 우선순위·'많이 찾는 지원' 정렬용. 없는 출처는 NULL.
ALTER TABLE programs ADD COLUMN IF NOT EXISTS views INTEGER;
COMMENT ON COLUMN programs.views IS '출처 포털 조회수 (정부24). 수집 때 갱신. NULL = 출처가 제공하지 않음';
CREATE INDEX IF NOT EXISTS idx_programs_views ON programs(views DESC NULLS LAST);
