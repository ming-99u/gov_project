-- 기존 글 점검 (docs/daily-routine.md ②)
-- 원문 확인일은 새 칸을 만들지 않고 collected_at(화면의 '정보 확인일')을 쓴다 — verify_next 가 원문을 다시 확인한 날로 올린다.
ALTER TABLE programs ADD COLUMN IF NOT EXISTS rules_version   TEXT;  -- 이 글을 쓴 가공 규칙 버전 (refine_rules.version)
ALTER TABLE programs ADD COLUMN IF NOT EXISTS link_status     TEXT;  -- ok / dead:404 / unreachable
ALTER TABLE programs ADD COLUMN IF NOT EXISTS link_checked_at DATE;
