-- 014: program_staging.prev_normalized — 공개 중인 사업의 원문이 바뀌었을 때 이전 원문을 보관.
--      publish 가 본문을 갱신하는 시점에 새 원문과 비교해 program_changes 를 남기고 비운다
--      (collect 때 바로 기록하면 변경 이력이 본문보다 먼저 화면에 보이던 문제).
ALTER TABLE program_staging ADD COLUMN IF NOT EXISTS prev_normalized JSONB;
COMMENT ON COLUMN program_staging.prev_normalized IS '재가공 대기 중인 공개 사업의 이전 원문 (publish 때 변경 이력 기록 후 NULL)';
COMMENT ON TABLE program_changes IS '지원사업 원문 변경 이력 — gov-data publish 가 본문 갱신 시 기록';
