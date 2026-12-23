-- ============================================================
-- fix_1223_gov_incheon_dream.sql  (2026-12-23 점검 — 데이터 보정, 스키마 변경 없음)
--
-- 왜 필요한가:
--   「인천 아이 꿈 수당 월 5만원 인천e음」(gov24:628000000739 · slug 아이-꿈-수당-지급-d4a625c2)이
--   정부24 원문("상시·기간 제한 없음")을 그대로 받아 사이트에 "상시 신청 가능"으로 나가고 있다.
--   그런데 인천시 공지(2026-12-09)가 사업 종료를 확정했다 —
--     · 신규 신청 마감: 2026년 12월 24일(목) 18:00까지
--     · 사업 종료일:    2026년 12월 31일(목)
--     · 인천e음 포인트 사용기한: 2027년 6월 30일(수)까지
--   근거: https://www.incheon.go.kr/welfare/WE070101/view?nttNo=2046401 (아동정책부서 032-440-4905)
--         https://www.incheon.go.kr/welfare/WE020480
--
-- 고치는 것 (실제 화면·메타·JSON-LD 에 나가는 칸):
--   · programs.deadline          '상시' → '2026.12.24.(목) 18:00까지'   (배지·메타 설명 "상시 신청할 수 있어요." 제거)
--   · programs.application_end   NULL → 2026-12-24                      (D-day·JSON-LD validThrough)
--   · programs.guide.quick.when  '상시 신청, 한 번 신청하면 계속 지급' → 종료 일정 문장 ("한눈에 보기 · 언제")
--   · programs.content_html      '언제 신청하나요' 문단의 '기간 제한 없이 신청할 수 있어요.' → 종료 일정
--   · program_staging.normalized (deadline_text·application_end·recruit_status) — 다음 반영에서 옛 값으로 돌아가지 않게
--   · program_staging.refined    (deadline·content_html·guide.quick.when·refine_notes) — 다음 apply-refined 가 옛 값으로 덮지 않게
--   * programs.summary 는 "인천에 사는 2016년 출생 아동이라면 매달 5만원을 인천e음 포인트로 받아요." 로
--     상시 표현이 없어 건드리지 않는다. FAQ·checklist·mistakes 에도 기간 표현은 없다.
--
-- 실행: Supabase SQL Editor 에서 한 번. 여러 번 돌려도 결과는 같다(이미 고친 행은 조건에 걸리지 않음).
-- slug 는 건드리지 않는다 — 주소가 바뀌면 검색·AI 가 물고 있던 링크가 404 가 된다.
-- ============================================================

BEGIN;

-- ① 공개 글(programs)
UPDATE programs
   SET deadline        = '2026.12.24.(목) 18:00까지',
       application_end = DATE '2026-12-24',
       content_html    = replace(
                           content_html,
                           '<h3>언제 신청하나요</h3><p>기간 제한 없이 신청할 수 있어요.</p>',
                           '<h3>언제 신청하나요</h3><p>신규 신청은 2026년 12월 24일(목) 18시까지 받아요. 사업은 2026년 12월 31일(목)에 종료되고, 인천e음 포인트는 2027년 6월 30일까지 쓸 수 있어요.</p>'
                         ),
       guide           = CASE
                           WHEN guide->'quick' IS NOT NULL THEN
                             jsonb_set(
                               guide,
                               '{quick,when}',
                               to_jsonb('신규 신청 2026년 12월 24일(목) 18:00까지 (사업 종료 2026년 12월 31일)'::text),
                               true
                             )
                           ELSE guide
                         END
 WHERE source = 'gov24'
   AND source_id = '628000000739'
   AND (
        deadline IS DISTINCT FROM '2026.12.24.(목) 18:00까지'
     OR application_end IS DISTINCT FROM DATE '2026-12-24'
     OR content_html LIKE '%<h3>언제 신청하나요</h3><p>기간 제한 없이 신청할 수 있어요.</p>%'
     OR guide->'quick'->>'when' IS DISTINCT FROM '신규 신청 2026년 12월 24일(목) 18:00까지 (사업 종료 2026년 12월 31일)'
   );

-- ② 대기 staging.normalized — 다음 반영에서 application_end·deadline 이 옛 값으로 돌아가지 않게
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

-- ③ 대기 staging.refined — 다음 apply-refined 가 옛 마감·본문·quick.when 을 다시 쓰지 않게
UPDATE program_staging
   SET refined = jsonb_set(
                   jsonb_set(
                     jsonb_set(
                       jsonb_set(
                         refined,
                         '{deadline}',
                         to_jsonb('2026.12.24.(목) 18:00까지'::text),
                         true
                       ),
                       '{content_html}',
                       to_jsonb(
                         replace(
                           refined->>'content_html',
                           '<h3>언제 신청하나요</h3><p>기간 제한 없이 신청할 수 있어요.</p>',
                           '<h3>언제 신청하나요</h3><p>신규 신청은 2026년 12월 24일(목) 18시까지 받아요. 사업은 2026년 12월 31일(목)에 종료되고, 인천e음 포인트는 2027년 6월 30일까지 쓸 수 있어요.</p>'
                         )
                       ),
                       true
                     ),
                     '{guide}',
                     CASE
                       WHEN refined->'guide'->'quick' IS NOT NULL THEN
                         jsonb_set(
                           refined->'guide',
                           '{quick,when}',
                           to_jsonb('신규 신청 2026년 12월 24일(목) 18:00까지 (사업 종료 2026년 12월 31일)'::text),
                           true
                         )
                       ELSE refined->'guide'
                     END,
                     true
                   ),
                   '{refine_notes}',
                   to_jsonb('정부24 원문은 상시·기간 제한 없음 안내지만, 인천시 2026-12-09 공지(nttNo=2046401)로 신규 신청 2026-12-24 18:00 마감·2026-12-31 사업 종료 확정 — 2026-12-23 수동 보정'::text),
                   true
                 )
 WHERE source = 'gov24'
   AND source_id = '628000000739'
   AND refined IS NOT NULL
   AND (
        refined->>'deadline' IS DISTINCT FROM '2026.12.24.(목) 18:00까지'
     OR refined->>'content_html' LIKE '%<h3>언제 신청하나요</h3><p>기간 제한 없이 신청할 수 있어요.</p>%'
     OR refined->'guide'->'quick'->>'when' IS DISTINCT FROM '신규 신청 2026년 12월 24일(목) 18:00까지 (사업 종료 2026년 12월 31일)'
     OR refined->>'refine_notes' IS DISTINCT FROM '정부24 원문은 상시·기간 제한 없음 안내지만, 인천시 2026-12-09 공지(nttNo=2046401)로 신규 신청 2026-12-24 18:00 마감·2026-12-31 사업 종료 확정 — 2026-12-23 수동 보정'
   );

COMMIT;

-- 확인용 (실행 뒤 눈으로 볼 때)
-- SELECT source_id, name, slug, deadline, application_end,
--        guide->'quick'->>'when' AS quick_when,
--        position('언제 신청하나요' in content_html) > 0 AS has_when_section,
--        content_html LIKE '%기간 제한 없이 신청할 수 있어요.%' AS still_always
--   FROM programs WHERE source = 'gov24' AND source_id = '628000000739';
-- SELECT source_id, stage, recruit_status,
--        normalized->>'application_end' AS norm_end,
--        normalized->>'deadline_text' AS norm_deadline,
--        refined->>'deadline' AS ref_deadline,
--        refined->'guide'->'quick'->>'when' AS ref_when
--   FROM program_staging WHERE source = 'gov24' AND source_id = '628000000739';
