-- ============================================================
-- fix_1231_gov_contact_cleanup.sql  (2026-12-31 점검 — 데이터 보정, 스키마 변경 없음)
--
-- 왜 필요한가:
--   2026-12-30 PR #202 의 normalize.contact() 규칙(담당자 실명 제거 · 반복 부서명 합침)은
--   **새로 정규화되는 행**에만 적용됐다. 이미 정규화돼 공개된 옛 programs / program_staging.normalized 행에는
--   옛 문의처가 그대로 남아, 12-31 점검 새 글 30건 중 5건의 상단 '문의' 칸이 어긋났다.
--
-- 고치는 것 (멱등 — 지금 값이 옛 모양일 때만 바꾼다. 여러 번 돌려도 결과는 같다):
--   ① 전주시 수도요금 감면(d1bd11f1)   '강은영 063-281-6816' → '063-281-6816'  (담당자 실명 제거)
--   ② 인천 전세피해 긴급생계비(8590262f) '인천전세피해지원센터 032-440-1805, 032-440-1805' → '인천전세피해지원센터 032-440-1805' (같은 번호 중복 제거)
--   ③ 강남구 산후도우미(03563df3)      '건강관리과 02-3423-7230, 건강관리과 02-3423-7261' → '건강관리과 02-3423-7230, 02-3423-7261' (반복 부서명 합침)
--   ④ 동대문구 전세피해 주거안정자금(8299f638) '…부동산정보과(전세피해지원센터) 02-2127-4211, …부동산정보과(전세피해지원센터) 02-2127-4418' → '동대문구 부동산정보과(전세피해지원센터) 02-2127-4211, 02-2127-4418'
--   ⑤ 목포시 전입축하금(4e6e3133)      '목포시 청년인구과/270-8505' → '목포시 청년인구과 061-270-8505' (빠진 지역번호 061)
--
--   · programs.contact          — 화면 상단 '문의' 칸이 읽는 값
--   · program_staging.normalized.contact — 다음 수집·반영에서 옛 문의처로 되돌아가지 않게 함께 맞춘다
--     (programs 같은 source·source_id 행을 join 해서 찾는다 — staging 에는 slug 가 없다)
--   · 코드 수정(같은 PR): normalize.contact() 가 공백·콤마로 이미 정리된 값에도
--     같은 번호 중복·여러 낱말 부서명 반복·빠진 지역번호(sido 인자)를 정리한다.
--     — 다음 정규화부터 이 5건과 같은 모양이 다시 생기지 않는다.
--
-- 적용 전 확인 (먼저 실행해서 현재 값과 대상 5건을 눈으로 본다 — 아직 UPDATE 하지 않는다):
--   SELECT slug, source, source_id, name, contact
--     FROM programs
--    WHERE slug IN (
--            '전주시-수도요금-감면-월-6450원-12900원-d1bd11f1',
--            '인천-전세사기-피해자-긴급생계비-200만원-8590262f',
--            '강남구-산후도우미-본인부담금-최대-100만원-환급-03563df3',
--            '동대문구-전세피해임차인-주거안정자금-100만원-8299f638',
--            '목포시-전입축하-지원금-2명-이상-전입한-세대에-상품권-기념품-4e6e3133'
--          );
--
-- 실행: Supabase SQL Editor 에서 한 번. (머지 뒤 언제든)
-- ============================================================

BEGIN;

-- ① 전주시 수도요금 감면 — 담당자 실명 '강은영' 제거
UPDATE programs
   SET contact = '063-281-6816'
 WHERE slug = '전주시-수도요금-감면-월-6450원-12900원-d1bd11f1'
   AND contact ~ '강은영'
   AND contact IS DISTINCT FROM '063-281-6816';

UPDATE program_staging s
   SET normalized = jsonb_set(s.normalized, '{contact}', to_jsonb('063-281-6816'::text), true)
  FROM programs p
 WHERE p.slug = '전주시-수도요금-감면-월-6450원-12900원-d1bd11f1'
   AND s.source = p.source
   AND s.source_id = p.source_id
   AND s.normalized->>'contact' ~ '강은영'
   AND s.normalized->>'contact' IS DISTINCT FROM '063-281-6816';

-- ② 인천 전세사기 피해자 긴급생계비 — 같은 번호 두 번 → 한 번
UPDATE programs
   SET contact = '인천전세피해지원센터 032-440-1805'
 WHERE slug = '인천-전세사기-피해자-긴급생계비-200만원-8590262f'
   AND contact ~ '032-440-1805'
   AND contact IS DISTINCT FROM '인천전세피해지원센터 032-440-1805';

UPDATE program_staging s
   SET normalized = jsonb_set(s.normalized, '{contact}', to_jsonb('인천전세피해지원센터 032-440-1805'::text), true)
  FROM programs p
 WHERE p.slug = '인천-전세사기-피해자-긴급생계비-200만원-8590262f'
   AND s.source = p.source
   AND s.source_id = p.source_id
   AND s.normalized->>'contact' ~ '032-440-1805'
   AND s.normalized->>'contact' IS DISTINCT FROM '인천전세피해지원센터 032-440-1805';

-- ③ 강남구 산후도우미 — 같은 부서명 반복 → 한 번
UPDATE programs
   SET contact = '건강관리과 02-3423-7230, 02-3423-7261'
 WHERE slug = '강남구-산후도우미-본인부담금-최대-100만원-환급-03563df3'
   AND contact ~ '02-3423-7230'
   AND contact IS DISTINCT FROM '건강관리과 02-3423-7230, 02-3423-7261';

UPDATE program_staging s
   SET normalized = jsonb_set(s.normalized, '{contact}', to_jsonb('건강관리과 02-3423-7230, 02-3423-7261'::text), true)
  FROM programs p
 WHERE p.slug = '강남구-산후도우미-본인부담금-최대-100만원-환급-03563df3'
   AND s.source = p.source
   AND s.source_id = p.source_id
   AND s.normalized->>'contact' ~ '02-3423-7230'
   AND s.normalized->>'contact' IS DISTINCT FROM '건강관리과 02-3423-7230, 02-3423-7261';

-- ④ 동대문구 전세피해 임차인 주거안정자금 — 긴 부서명 반복 → 한 번
UPDATE programs
   SET contact = '동대문구 부동산정보과(전세피해지원센터) 02-2127-4211, 02-2127-4418'
 WHERE slug = '동대문구-전세피해임차인-주거안정자금-100만원-8299f638'
   AND contact ~ '02-2127-4211'
   AND contact IS DISTINCT FROM '동대문구 부동산정보과(전세피해지원센터) 02-2127-4211, 02-2127-4418';

UPDATE program_staging s
   SET normalized = jsonb_set(s.normalized, '{contact}', to_jsonb('동대문구 부동산정보과(전세피해지원센터) 02-2127-4211, 02-2127-4418'::text), true)
  FROM programs p
 WHERE p.slug = '동대문구-전세피해임차인-주거안정자금-100만원-8299f638'
   AND s.source = p.source
   AND s.source_id = p.source_id
   AND s.normalized->>'contact' ~ '02-2127-4211'
   AND s.normalized->>'contact' IS DISTINCT FROM '동대문구 부동산정보과(전세피해지원센터) 02-2127-4211, 02-2127-4418';

-- ⑤ 목포시 전입축하금 — 지역번호 빠진 시내번호에 061 붙임 (본문의 '061-270-8505' 와 같게)
UPDATE programs
   SET contact = '목포시 청년인구과 061-270-8505'
 WHERE slug = '목포시-전입축하-지원금-2명-이상-전입한-세대에-상품권-기념품-4e6e3133'
   AND contact ~ '270-8505'
   AND contact IS DISTINCT FROM '목포시 청년인구과 061-270-8505';

UPDATE program_staging s
   SET normalized = jsonb_set(s.normalized, '{contact}', to_jsonb('목포시 청년인구과 061-270-8505'::text), true)
  FROM programs p
 WHERE p.slug = '목포시-전입축하-지원금-2명-이상-전입한-세대에-상품권-기념품-4e6e3133'
   AND s.source = p.source
   AND s.source_id = p.source_id
   AND s.normalized->>'contact' ~ '270-8505'
   AND s.normalized->>'contact' IS DISTINCT FROM '목포시 청년인구과 061-270-8505';

COMMIT;

-- 확인용 (실행 뒤 눈으로 볼 때 — 5건 모두 고친 값이어야 한다)
-- SELECT slug, contact FROM programs
--  WHERE slug IN (
--          '전주시-수도요금-감면-월-6450원-12900원-d1bd11f1',
--          '인천-전세사기-피해자-긴급생계비-200만원-8590262f',
--          '강남구-산후도우미-본인부담금-최대-100만원-환급-03563df3',
--          '동대문구-전세피해임차인-주거안정자금-100만원-8299f638',
--          '목포시-전입축하-지원금-2명-이상-전입한-세대에-상품권-기념품-4e6e3133'
--        );
-- SELECT p.slug, s.normalized->>'contact' AS staged_contact
--   FROM program_staging s JOIN programs p USING (source, source_id)
--  WHERE p.slug IN ( … 위 5개 … );
