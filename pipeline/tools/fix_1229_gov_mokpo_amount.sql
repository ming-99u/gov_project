-- ============================================================
-- fix_1229_gov_mokpo_amount.sql  (2026-12-29 점검 — 데이터 보정, 스키마 변경 없음)
--
-- 왜 필요한가:
--   「목포시 전입축하금, 2명 이상 전입 세대에 상품권·기념품」
--   (slug: 목포시-전입축하-지원금-2명-이상-전입한-세대에-상품권-기념품-4e6e3133 · gov24:480000000122)이
--   2026-12-29 갱신에서 정부24 원문의 혜택 목록이
--     옛: 「목포사랑상품권, 종량제봉투 20L 10매, 전입기념품(바인더 또는 에코백)을 줘요.」
--     새: 「목포사랑상품권 등 전입환영 기념품을 줘요.」
--   로 바뀌었는데, 반영 단계의 본문 후퇴 가드(기존 40자 이상 · 새 값이 기존의 60% 미만이면 옛 값 유지)가
--   `amount` 칸을 옛 문구로 되돌렸다(아침 반영 로그 `regression_guarded 1`). 본문·guide·FAQ 는 가드를 거치지
--   않아 새 문구로 저장돼, 카드·API 의 지원금액 칸만 다른 문구를 보여 주는 상태다.
--   * 코드 수정(같은 PR): mcp/gov_data/src/gov_data/core/pipeline.py REGRESSION_GUARD_FIELDS 에서 `amount` 제외
--     — 다음 갱신부터 재발하지 않는다.
--   * program_staging.refined 는 이미 새 문구(apply-refined 가 저장) — 이 SQL 은 공개 글(programs)만 고친다.
--   * guide->quick->amount 는 새 payload 로 이미 '목포사랑상품권 등 전입환영 기념품' 이지만, 옛 값으로 남은
--     경우를 대비해 함께 맞춘다.
--
-- 이 SQL 이 하는 일 (여러 번 돌려도 결과는 같다 — 이미 맞는 행은 조건에 걸리지 않는다):
--   ① programs.amount = '- 목포사랑상품권 등 전입환영 기념품을 줘요.'   (새 본문 '이만큼 받아요'와 같은 문구)
--   ② programs.guide->quick->amount 가 옛 문구면 '목포사랑상품권 등 전입환영 기념품' 으로 맞춘다
--   * slug·제목·content_html·guide 의 나머지 칸은 건드리지 않는다.
--
-- 적용 전 확인 (먼저 실행해서 현재 값과 대상 1건을 눈으로 본다 — 아직 UPDATE 하지 않는다):
--   SELECT id, source, source_id, slug, name, status, amount,
--          guide->'quick'->>'amount' AS quick_amount
--     FROM programs
--    WHERE slug = '목포시-전입축하-지원금-2명-이상-전입한-세대에-상품권-기념품-4e6e3133';
--
-- 실행: Supabase SQL Editor 에서 한 번. (머지 뒤 언제든)
-- ============================================================

BEGIN;

-- ① 공개 글(programs) — 지원금액 칸과 guide.quick.amount 를 새 공식 문구로
UPDATE programs
   SET amount = '- 목포사랑상품권 등 전입환영 기념품을 줘요.',
       guide  = CASE
                  WHEN guide->'quick' IS NOT NULL
                  THEN jsonb_set(guide, '{quick,amount}', to_jsonb('목포사랑상품권 등 전입환영 기념품'::text), true)
                  ELSE guide
                END
 WHERE slug = '목포시-전입축하-지원금-2명-이상-전입한-세대에-상품권-기념품-4e6e3133'
   AND (
        amount IS DISTINCT FROM '- 목포사랑상품권 등 전입환영 기념품을 줘요.'
     OR (
          guide->'quick' IS NOT NULL
      AND guide->'quick'->>'amount' IS DISTINCT FROM '목포사랑상품권 등 전입환영 기념품'
     )
   );

COMMIT;

-- 확인용 (실행 뒤 눈으로 볼 때)
-- SELECT slug, amount, guide->'quick'->>'amount' AS quick_amount, status
--   FROM programs
--  WHERE slug = '목포시-전입축하-지원금-2명-이상-전입한-세대에-상품권-기념품-4e6e3133';
-- SELECT position('목포사랑상품권 등 전입환영 기념품을 줘요.' in content_html) > 0 AS body_matches
--   FROM programs
--  WHERE slug = '목포시-전입축하-지원금-2명-이상-전입한-세대에-상품권-기념품-4e6e3133';
