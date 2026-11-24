-- 025: 2차 가공 영구 스킵 — 대기열에서 뺀 건을 기록해 두고 다시 내보내지 않는다.
--
-- 왜 필요한가: 2차 가공에서 수요 미달·원문 부실·신규신청 불가로 뺀 건은 stage 가 `normalized` 그대로라
-- 다음 `export-pending`(Actions)·`staging_next`(데스크톱)에 또 나왔다(2026-11-24 한 배치: 80건 중 31건 제외 →
-- 다음 배치에 그 31건이 다시 섞여 실효 신규 처리량이 62%로 떨어졌다).
--
-- 이제 그런 건은 `stage='skipped'` 로 내린다. stage 는 006 에서 자유 문자열(TEXT)이라 CHECK 제약이 없다 —
-- 이 마이그레이션을 실행하지 않은 DB 에서도 스킵 자체는 동작하고(stage 만 변경), 아래 두 칸이 없어
-- 사유·시각만 기록되지 않는다(코드가 PGRST204 를 보고 컬럼 없이 다시 쓴다).
--
-- `filtered` 와 구분하는 이유: `filtered` 는 모집 상태(마감·접수예정)로 걸러진 것이라 수집의
-- `_reopen_upcoming` 이 접수 시작일에 다시 올리고 `staging_requeue` 로 되살릴 수 있다. `skipped` 는
-- "이 원문은 가공하지 않는다"는 판단이라, 출처가 원문을 고쳐 해시가 바뀔 때만 다시 올라온다.
-- 되돌릴 때는 MCP `staging_unskip`(또는 같은 UPDATE)을 쓴다.

ALTER TABLE program_staging ADD COLUMN IF NOT EXISTS skipped_at     TIMESTAMPTZ;
ALTER TABLE program_staging ADD COLUMN IF NOT EXISTS skipped_reason TEXT;
COMMENT ON COLUMN program_staging.skipped_at     IS '2차 가공에서 빼 영구 스킵한 시각 (stage=''skipped'')';
COMMENT ON COLUMN program_staging.skipped_reason IS '스킵 사유 — 수요 미달·원문 부실·신규신청 불가 등 한 줄';

-- 스킵 건을 세고 되돌릴 때 쓴다 (006 의 idx_staging_stage 가 (stage, source) 라 이미 덮는다 — 명시적으로 남겨 둔다)
CREATE INDEX IF NOT EXISTS idx_staging_stage_skipped ON program_staging(stage) WHERE stage = 'skipped';

-- 참고: 이미 쌓인 스킵 대상을 일괄로 표시하지는 않는다 — 무엇을 뺐는지는 그때그때의 판단이라
--       코드(export-pending 의 skipped[] / MCP staging_skip)로만 남긴다.
