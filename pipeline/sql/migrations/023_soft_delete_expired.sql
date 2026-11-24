-- 023: 마감 정리를 소프트 딜리트로 — 마감된 글은 지우지 않고 내리고, 유예(기본 30일)가 지난 뒤에만 영구 삭제.
--
-- 예전에는 종료일이 지난 글을 cleanup_expired 가 바로 DELETE 했다. 그러면
--   ① 마감 직후 상세 주소가 404 가 되어, 그 주소로 들어온 사람·검색엔진이 볼 것이 없고
--   ② 출처가 기간을 연장·재공고해도 우리 쪽 글은 이미 사라져 되살릴 기록이 없다.
-- 이제는 두 단계로 나눈다.
--   ① 소프트 딜리트 — status='expired' + deleted_at=NOW(). 웹은 published/draft 만 읽으므로
--      목록·검색·추천·비교·사이트맵에서 바로 빠지고, 상세 주소는 "마감된 지원사업" 안내로 남는다.
--      출처가 다시 열리면 publish 가 status='published' 로 되돌린다 (deleted_at 도 비운다).
--   ② 영구 삭제 — deleted_at 이 유예(기본 30일)보다 오래된 status='expired' 행만 programs·blog_posts 에서 지운다.
--
-- 안전장치: 이 마이그레이션을 아직 실행하지 않은 DB 에서도 gov_data 는 그대로 돈다.
-- deleted_at 컬럼이 없으면 status 만 'expired' 로 바꿔 화면에서 숨기고(영구 삭제 기준은 신청 종료일로 대체),
-- 결과에 deleted_at_skipped=true 를 남겨 사람이 이 파일을 실행하게 한다 (022 의 detail_columns_skipped 와 같은 방식).
--
-- status 값: draft | published | error (schema.sql) + expired(마감으로 내림, 비노출).

ALTER TABLE programs ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

COMMENT ON COLUMN programs.deleted_at IS
  '마감 정리가 글을 내린 시각(소프트 딜리트). status=expired 와 함께 쓴다. 이 값이 유예(기본 30일)보다 오래되면 영구 삭제 대상';

-- 영구 삭제 대상 찾기용 — 내려간 글은 소수라 부분 인덱스로 충분하다
CREATE INDEX IF NOT EXISTS idx_programs_soft_deleted
  ON programs (deleted_at) WHERE status = 'expired';

-- 목록·검색이 쓰는 status 인덱스는 그대로 두고, 내려간 글의 종료일 조회(유예 계산 대체 경로)만 보탠다
CREATE INDEX IF NOT EXISTS idx_programs_expired_end
  ON programs (application_end) WHERE status = 'expired';
