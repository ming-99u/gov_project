-- ============================================================
-- fix_1221_gov_contact.sql  (2026-12-21 점검 — 데이터 보정, 스키마 변경 없음)
--
-- 왜 필요한가:
--   천안시 가정간호사업(gov24:O00107400013 · slug 천안시-가정간호사업-병원-대신-집으로-찾아오는-간호-ce611a54)의
--   문의처가 정부24 원문 "공공의료팀/041-570-7381||공공의료팀/041-570-7382" 그대로 저장돼
--   상세 문의 칸에 "공공의료팀 041-570-7381, 공공의료팀 041-570-7382" 처럼 같은 부서명이 두 번 보였다.
--
-- 고치는 것:
--   · programs.contact → "공공의료팀 041-570-7381, 041-570-7382"
--   · program_staging.normalized.contact — 다음 반영에서 옛 문의처가 되돌아오지 않게
--
-- 코드도 함께 고쳤다(PR): gov24 목록(전화문의)·상세(문의처)를 normalize.contact 로 정리해 같은 부서명 반복을 뺀다.
--
-- 실행: Supabase SQL Editor 에서 한 번. 여러 번 돌려도 결과는 같다.
-- ============================================================

BEGIN;

UPDATE programs
   SET contact = '공공의료팀 041-570-7381, 041-570-7382'
 WHERE source = 'gov24'
   AND source_id = 'O00107400013'
   AND contact = '공공의료팀/041-570-7381||공공의료팀/041-570-7382';

UPDATE program_staging
   SET normalized = jsonb_set(normalized, '{contact}', to_jsonb('공공의료팀 041-570-7381, 041-570-7382'::text))
 WHERE source = 'gov24'
   AND source_id = 'O00107400013'
   AND normalized->>'contact' = '공공의료팀/041-570-7381||공공의료팀/041-570-7382';

COMMIT;

-- 확인용 (실행 뒤 눈으로 볼 때)
-- SELECT source_id, name, slug, contact FROM programs WHERE source = 'gov24' AND source_id = 'O00107400013';
