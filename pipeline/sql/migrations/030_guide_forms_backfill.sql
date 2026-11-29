-- ============================================================
-- 030_guide_forms_backfill.sql
-- 이미 공개된 글의 programs.guide['forms'] 를 원문(program_staging.normalized.extra.forms)으로 채운다.
--
-- 왜 필요한가:
--   1차 가공은 복지로 basfrmList(서식·공고문 링크)를 extra.forms 에 ["서식명 https://…"] 로 담아 두었지만,
--   화면의 다운로드 버튼은 guide.forms [{"name","url"}] 를 읽는다. PR(feat/attachment-parsing-and-forms)이
--   반영되기 전에 공개된 글은 guide.forms 가 없어 버튼이 뜨지 않는다. 이 SQL 은 그 글들만 채운다.
--   (이후에 공개되는 글은 apply 단계의 _program_row 가 원문 목록으로 자동으로 채운다 — 이 SQL 을 다시 돌릴 필요 없음)
--
-- 안전한 이유:
--   - status='published' 만 건드린다 (초안·마감·보류 글은 그대로). guide 가 NULL 인 글도 건드리지 않는다
--     ({"forms": …} 만 있는 guide 를 만들면 guide_next 대기열에서 빠져 해설을 못 받는다 — 그런 글은 가공 때 채워진다).
--   - guide 가 NULL 이면 '{}' 로 시작하고, 이미 있던 guide.forms 항목은 같은 url 이면 한 번만 남긴다.
--   - https 주소만 넣는다 (http·javascript: 등은 버린다 — 웹 lib/program-guide.ts 와 같은 기준).
--   - 이름이 비면 '서식', 100자에서 자르고, 주소 중복은 제거하고 8개까지만 (규칙 6항-2).
--   - `첨부파일없음.hwp` 같은 원문 자리표시 줄은 넣지 않는다 (버튼을 눌러도 빈 파일을 받는다).
--   - 여러 번 돌려도 결과가 같다 (원문에서 다시 계산해 덮어쓴다).
--
-- 실행: Supabase SQL Editor 에서 그대로. 먼저 아래 SELECT 로 대상 건수를 확인해도 된다.
-- ============================================================

-- (확인용) 대상 건수
-- SELECT count(DISTINCT p.id)
-- FROM programs p
-- JOIN program_staging s ON s.source = p.source AND s.source_id = p.source_id
-- WHERE p.status = 'published'
--   AND jsonb_typeof(s.normalized->'extra'->'forms') = 'array'
--   AND jsonb_array_length(s.normalized->'extra'->'forms') > 0;

WITH parsed AS (
  SELECT
    p.id,
    left(
      coalesce(
        nullif(btrim(regexp_replace(f, '\s*https?://\S+\s*$', '')), ''),
        '서식'
      ),
      100
    ) AS name,
    substring(f FROM 'https://\S+') AS url,
    -- 자리표시 비교용 키 — 확장자·공백·문장부호·끝번호를 떼고 소문자로 (파이프라인 normalize.py 와 같은 목록)
    regexp_replace(
      regexp_replace(
        regexp_replace(
          lower(btrim(regexp_replace(f, '\s*https?://\S+\s*$', ''))),
          '\.(hwp|hwpx|hml|pdf|docx?|xlsx?|pptx?|zip|alz|7z|rar|txt|csv|jpe?g|png|gif|bmp|tiff?)$',
          '',
          'i'
        ),
        '[[:space:].,·、…_~''"“”‘’()\[\]{}<>|/\\-]+',
        '',
        'g'
      ),
      '\d+$',
      ''
    ) AS name_key
  FROM programs p
  JOIN program_staging s
    ON s.source = p.source AND s.source_id = p.source_id
  CROSS JOIN LATERAL jsonb_array_elements_text(
    CASE
      WHEN jsonb_typeof(s.normalized->'extra'->'forms') = 'array'
        THEN s.normalized->'extra'->'forms'
      ELSE '[]'::jsonb
    END
  ) AS f
  WHERE p.status = 'published'
    -- guide 가 아예 NULL 인 글은 건드리지 않는다. {"forms": …} 만 있는 guide 를 만들면
    -- guide_next(해설 없는 글, guide IS NULL) 대기열에서 그 글이 빠져 해설을 영영 못 받는다.
    -- 그런 글은 2차 가공 때 _program_row 가 원문 forms 로 채운다.
    AND p.guide IS NOT NULL
),
capped AS (
  SELECT
    id,
    jsonb_agg(jsonb_build_object('name', name, 'url', url) ORDER BY url) AS forms
  FROM (
    SELECT DISTINCT ON (id, url) id, name, url
    FROM parsed
    WHERE url IS NOT NULL
      -- 원문이 `첨부파일없음.hwp` 같은 자리표시 줄을 줄 때가 있다 (첨부가 없는 복지로 공고).
      -- 버튼을 눌러도 빈 파일을 받으므로 넣지 않는다.
      AND name_key NOT IN (
        '첨부파일없음', '첨부파일없습니다', '첨부파일이없습니다', '첨부파일없슴', '첨부파일미첨부',
        '첨부없음', '첨부없습니다', '첨부없슴', '첨부파일', '파일없음',
        '서식없음', '서식없습니다', '별첨없음', '미첨부', '무첨부',
        '해당없음', '해당사항없음', '해당사항없슴', '없음',
        'na', 'none', 'null', 'placeholder'
      )
    ORDER BY id, url, name
  ) unique_forms
  GROUP BY id
),
merged AS (
  SELECT
    p.id,
    coalesce(p.guide->'forms', '[]'::jsonb) || c.forms AS forms
  FROM programs p
  JOIN capped c ON c.id = p.id
),
deduped AS (
  SELECT
    m.id,
    (
      -- 서브쿼리 결과의 컬럼 이름은 elem 이다. 별칭 u 는 표 이름이므로 u.elem 으로 집어야 한다
      -- (u->>'url' 로 쓰면 "record ->> unknown" 으로 실패한다 — 2026-11-30 첫 실행 때 확인).
      SELECT jsonb_agg(jsonb_build_object('name', u.elem->>'name', 'url', u.elem->>'url') ORDER BY u.elem->>'url')
      FROM (
        SELECT DISTINCT ON (t.elem->>'url') t.elem
        FROM jsonb_array_elements(m.forms) AS t(elem)
        WHERE t.elem->>'url' LIKE 'https://%'
          AND t.elem->>'name' IS NOT NULL
        ORDER BY t.elem->>'url'
        LIMIT 8
      ) u
    ) AS forms
  FROM merged m
)
UPDATE programs p
SET guide = jsonb_set(coalesce(p.guide, '{}'::jsonb), '{forms}', d.forms, true)
FROM deduped d
WHERE p.id = d.id
  AND d.forms IS NOT NULL
  AND jsonb_array_length(d.forms) > 0;

-- (확인용) 채워진 글 수
-- SELECT count(*) FROM programs WHERE status = 'published' AND jsonb_array_length(coalesce(guide->'forms', '[]'::jsonb)) > 0;
