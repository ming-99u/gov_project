-- ============================================================
-- 031_guide_forms_drop_placeholders.sql
-- 공개 글 programs.guide['forms'] 에 섞인 원문 자리표시(첨부파일없음.hwp 등)를 지운다.
--
-- 왜 필요한가:
--   030 백필이 원문(program_staging.normalized.extra.forms)을 그대로 옮겨서, 첨부가 없는 복지로 공고의
--   `첨부파일없음.hwp` 줄까지 서식 목록에 들어갔다. 화면에는 "관련 서식 · 공고문" 카드와 다운로드 버튼이
--   생기지만 눌러도 빈 파일을 받는다. 파이프라인(normalize.parse_forms)·화면(lib/program-guide.ts)은
--   이제 이런 이름을 거르므로, 이미 들어간 것만 이 SQL 로 정리한다.
--
-- 안전한 이유:
--   - status='published' 의 guide.forms 배열만 본다. 다른 칸은 그대로 둔다.
--   - 자리표시가 아닌 항목은 순서 그대로 남긴다.
--   - 지우고 나서 남은 항목이 없으면 guide 에서 forms 키를 뺀다 (빈 배열을 남기지 않는다).
--   - 여러 번 돌려도 결과가 같다 (바뀌는 글이 없으면 0건).
--
-- 실행: Supabase SQL Editor 에서 그대로. 먼저 아래 SELECT 로 대상 건수를 확인해도 된다.
-- ============================================================

-- (확인용) 자리표시가 들어간 공개 글과 항목
-- SELECT p.slug, t.elem->>'name' AS name, t.elem->>'url' AS url
-- FROM programs p
-- CROSS JOIN LATERAL jsonb_array_elements(p.guide->'forms') AS t(elem)
-- WHERE p.status = 'published'
--   AND regexp_replace(
--         regexp_replace(
--           regexp_replace(lower(t.elem->>'name'),
--             '\.(hwp|hwpx|hml|pdf|docx?|xlsx?|pptx?|zip|alz|7z|rar|txt|csv|jpe?g|png|gif|bmp|tiff?)$', '', 'i'),
--           '[[:space:].,·、…_~''"“”‘’()\[\]{}<>|/\\-]+', '', 'g'),
--         '\d+$', '')
--       IN ('첨부파일없음', '첨부파일없습니다', '첨부파일이없습니다', '첨부파일없슴', '첨부파일미첨부',
--           '첨부없음', '첨부없습니다', '첨부없슴', '첨부파일', '파일없음',
--           '서식없음', '서식없습니다', '별첨없음', '미첨부', '무첨부',
--           '해당없음', '해당사항없음', '해당사항없슴', '없음',
--           'na', 'none', 'null', 'placeholder')
-- ORDER BY p.slug, name;

WITH cleaned AS (
  SELECT
    p.id,
    (
      SELECT jsonb_agg(t.elem ORDER BY t.ord)
      FROM jsonb_array_elements(p.guide->'forms') WITH ORDINALITY AS t(elem, ord)
      WHERE regexp_replace(
              regexp_replace(
                regexp_replace(lower(coalesce(t.elem->>'name', '')),
                  '\.(hwp|hwpx|hml|pdf|docx?|xlsx?|pptx?|zip|alz|7z|rar|txt|csv|jpe?g|png|gif|bmp|tiff?)$', '', 'i'),
                '[[:space:].,·、…_~''"“”‘’()\[\]{}<>|/\\-]+', '', 'g'),
              '\d+$', '')
            NOT IN (
              '첨부파일없음', '첨부파일없습니다', '첨부파일이없습니다', '첨부파일없슴', '첨부파일미첨부',
              '첨부없음', '첨부없습니다', '첨부없슴', '첨부파일', '파일없음',
              '서식없음', '서식없습니다', '별첨없음', '미첨부', '무첨부',
              '해당없음', '해당사항없음', '해당사항없슴', '없음',
              'na', 'none', 'null', 'placeholder'
            )
    ) AS forms
  FROM programs p
  WHERE p.status = 'published'
    AND jsonb_typeof(p.guide->'forms') = 'array'
)
UPDATE programs p
SET guide = CASE
    WHEN c.forms IS NULL OR jsonb_array_length(c.forms) = 0 THEN p.guide - 'forms'
    ELSE jsonb_set(p.guide, '{forms}', c.forms, true)
  END
FROM cleaned c
WHERE p.id = c.id
  AND coalesce(p.guide->'forms', '[]'::jsonb) <> coalesce(c.forms, '[]'::jsonb);

-- (확인용) 정리 후 남은 서식이 있는 공개 글 수
-- SELECT count(*) FROM programs WHERE status = 'published' AND jsonb_array_length(coalesce(guide->'forms', '[]'::jsonb)) > 0;
