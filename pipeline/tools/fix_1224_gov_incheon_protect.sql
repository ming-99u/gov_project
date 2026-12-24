-- ============================================================
-- fix_1224_gov_incheon_protect.sql  (2026-12-24 점검 — 데이터 보정 복원, 스키마 변경 없음)
--
-- 왜 필요한가:
--   12-23 SQL(fix_1223_gov_incheon_dream.sql)로 「인천 아이 꿈 수당」(gov24:628000000739 ·
--   slug 아이-꿈-수당-지급-d4a625c2)의 마감을 '2026.12.24.(목) 18:00까지'·application_end 2026-12-24 로
--   보정했지만, 12-24 05:30 collect 가 정부24 원문("상시·기간 제한 없음")으로 program_staging.normalized 를
--   다시 덮었다. 그 결과 apply-refined 가 programs.application_end 까지 NULL 로 되돌렸다
--   (deadline 문구는 12-23 보정을 유지해서 화면·validThrough 는 계속 2026-12-24 로 정상).
--
--   코드(이 PR): mcp/gov_data/src/gov_data/core/overrides.py 의 MANUAL_OVERRIDES 에 이 건을 등록하고
--   collect 가 1차 가공 직후에 적용한다 — 원문이 '상시'인 동안은 매일 보정값(application_end·deadline_text·
--   recruit_status)을 유지하고, 원문이 실제 종료일을 주면 원문이 이긴다.
--
-- 이 SQL 이 하는 일 (여러 번 돌려도 결과는 같다 — 이미 맞는 행은 조건에 걸리지 않는다):
--   ① programs.application_end  NULL → 2026-12-24   (D-day·필터·정렬에 쓰는 구조화 종료일 복원)
--      programs.deadline 이 '상시' 등으로 돌아가 있으면 '2026.12.24.(목) 18:00까지' 로 맞춘다
--   ② program_staging.normalized — application_end '2026-12-24' · deadline_text '2026.12.24.(목) 18:00까지'
--      · recruit_status 'open' + recruit_status 컬럼 'open'
--   * 12-25 이후에는 application_end(12-24)가 지난 날이라 다음 마감 정리(cleanup_expired)가 정상적으로 내린다.
--   * slug 는 건드리지 않는다 — 주소가 바뀌면 검색·AI 가 물고 있던 링크가 404 가 된다.
--
-- 실행: Supabase SQL Editor 에서 한 번. (머지 뒤 언제든 — 12-25 05:30 collect 전에 실행 권장)
-- ============================================================

BEGIN;

-- ① 공개 글(programs)
UPDATE programs
   SET application_end = DATE '2026-12-24',
       deadline        = CASE
                           WHEN deadline IS DISTINCT FROM '2026.12.24.(목) 18:00까지'
                           THEN '2026.12.24.(목) 18:00까지'
                           ELSE deadline
                         END
 WHERE source = 'gov24'
   AND source_id = '628000000739'
   AND (
        application_end IS DISTINCT FROM DATE '2026-12-24'
     OR deadline IS DISTINCT FROM '2026.12.24.(목) 18:00까지'
   );

-- ② 대기 staging.normalized — 다음 수집·재가공에서 application_end 가 NULL 로 돌아가지 않게
UPDATE program_staging
   SET normalized     = jsonb_set(
                          jsonb_set(
                            jsonb_set(normalized, '{application_end}', to_jsonb('2026-12-24'::text), true),
                            '{deadline_text}',
                            to_jsonb('2026.12.24.(목) 18:00까지'::text),
                            true
                          ),
                          '{recruit_status}',
                          to_jsonb('open'::text),
                          true
                        ),
       recruit_status = 'open'
 WHERE source = 'gov24'
   AND source_id = '628000000739'
   AND (
        normalized->>'application_end' IS DISTINCT FROM '2026-12-24'
     OR normalized->>'deadline_text' IS DISTINCT FROM '2026.12.24.(목) 18:00까지'
     OR normalized->>'recruit_status' IS DISTINCT FROM 'open'
     OR recruit_status IS DISTINCT FROM 'open'
   );

COMMIT;

-- 확인용 (실행 뒤 눈으로 볼 때)
-- SELECT source_id, name, slug, deadline, application_end
--   FROM programs WHERE source = 'gov24' AND source_id = '628000000739';
-- SELECT source_id, stage, recruit_status,
--        normalized->>'application_end' AS norm_end,
--        normalized->>'deadline_text' AS norm_deadline,
--        normalized->>'recruit_status' AS norm_status
--   FROM program_staging WHERE source = 'gov24' AND source_id = '628000000739';
