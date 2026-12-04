-- 035: program_staging 대기열 조회 인덱스 — statement timeout(57014) 재발 방지
--
-- 왜 필요한가 (2026-12-05)
--   Actions ① 수집의 `export-pending` 이 `program_staging` 에서 **57014 statement timeout** 으로 한 번 실패했다
--   (같은 실행을 다시 돌리면 성공). 그 뒤로도 `pending_normalized` 가 1만 건대라 대기열을 뽑을 때마다
--   `stage='normalized'` 전체를 `item_date DESC NULLS LAST, collected_at DESC` 로 정렬해 상위 N건만 쓴다.
--   006 의 `idx_staging_stage(stage, source)` 는 이 정렬을 받쳐 주지 못해 매번 1만 행을 정렬한다.
--
-- 이 파일이 만드는 것 (여러 번 실행해도 안전)
--   ① 대기열 본선 — stage 로 거르고 item_date·collected_at 으로 정렬해 limit 만 읽는다.
--      PostgREST 의 `order=item_date.desc.nullslast,collected_at.desc` 와 정렬 방향·NULL 순서를 그대로 맞춘다
--      (순서가 다르면 인덱스를 못 타고 다시 정렬한다).
--   ② 원문이 바뀐 글 레인 — `prev_normalized is not null` 조건이 붙는 두 번째 조회용 부분 인덱스.
--
-- 적용 방법: Supabase Dashboard → SQL Editor 에 이 파일을 붙여 넣고 실행한다(코드 배포와 무관, 즉시 효과).
--   실행 확인:
--     select indexname from pg_indexes
--      where tablename = 'program_staging' and indexname like 'idx_staging_%';
--   되돌리기(문제가 생기면): drop index if exists public.idx_staging_stage_item_date;

CREATE INDEX IF NOT EXISTS idx_staging_stage_item_date
  ON public.program_staging (stage, item_date DESC NULLS LAST, collected_at DESC);

CREATE INDEX IF NOT EXISTS idx_staging_stage_changed
  ON public.program_staging (stage, item_date DESC NULLS LAST)
  WHERE prev_normalized IS NOT NULL;

-- 통계를 새로 모아 플래너가 새 인덱스를 바로 쓰게 한다
ANALYZE public.program_staging;

COMMENT ON INDEX public.idx_staging_stage_item_date IS
  '2차 가공 대기열(normalized) 조회 — stage 필터 + item_date·collected_at 정렬 (2026-12-05 57014 방지)';
COMMENT ON INDEX public.idx_staging_stage_changed IS
  '원문이 바뀐 글(prev_normalized is not null) 레인 조회 — export-pending·staging_next';
