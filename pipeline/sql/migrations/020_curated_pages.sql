-- 020: 큐레이션 페이지(curated_pages) — /guide(상황별 가이드)·/compare(제도 비교) 본문과 연결 사업을 DB 에서 관리한다.
--
-- 왜 표로 옮기나: 지금은 본문이 web/lib/guides.ts·web/lib/compares.ts 의 상수라 고치려면 배포가 필요하고,
-- 연결된 지원사업도 분야 링크(/category/…)로만 걸려 있어 gov_data 수집 결과(마감·모집 상태)가 바로 반영되지 않는다.
-- 웹은 이 표를 먼저 읽고(publicDb 5분 캐시), 비어 있거나 DB 미연결(빌드 등)이면 정적 데이터로 돌아간다 —
-- 마이그레이션·시드 전에도 사이트가 그대로 뜬다.
--
-- kind: 'guide'(/guide/[slug]) | 'compare'(/compare/[slug]) | 'calc_rule'(계산기 법정 수치, slug = /calculator/<slug>)
-- payload: 본문 나머지(lib/guides.ts·lib/compares.ts 의 인터페이스와 같은 모양)
--   guide   → { intro, who[], steps[{phase,items[]}], documents[], calculators[{href,label}],
--               compares[{href,label}], programs[{href,label,note}], faqs[{q,a}], official{href,label}, color }
--   compare → { intro, a{name,href,summary}, b{...}, verdict, table{head[3],rows[3][]},
--               overlap{title,points[]}, choose[{when,pick}], calculators[], guides[], faqs[], official{}, color }
--   calc_rule → 계산기 법정 수치의 **덮어쓸 칸만**(lib/calc-rules.ts DEFAULT_CALC_RULES 와 같은 모양).
--               slug 는 /calculator/<slug> — unemployment·parental-leave·health-insurance·earned-income·
--               basic-pension·jeonse-loan·severance. 웹은 기본값 위에 이 값만 병합하고(5분 캐시), 없으면 기본값으로 계산한다.
--               상한이 없는 구간은 null (JSON 에서 Infinity 를 쓰지 않는다).
-- linked_program_slugs: 이 페이지에 직접 걸 지원사업(programs.slug) — 비어 있으면 category_tags 로 채운다
-- category_tags: 분야(출산/육아/청년/주거/창업/기타복지) — 연결 사업을 분야로 모아 보여줄 때
-- verified_at: 내용을 마지막으로 확인한 날. 웹의 '내용 확인일' 이자, gov_daily 가 오래된 페이지를 찾는 기준
-- status: published(사이트 공개) | draft(작성 중, 웹 비노출) | archived(내림)

CREATE TABLE IF NOT EXISTS curated_pages (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind                  TEXT NOT NULL CHECK (kind IN ('guide', 'compare', 'calc_rule')),
  slug                  TEXT NOT NULL,
  title                 TEXT NOT NULL,
  short                 TEXT,
  description           TEXT,
  keywords              TEXT[] NOT NULL DEFAULT '{}',
  payload               JSONB NOT NULL DEFAULT '{}'::jsonb,
  linked_program_slugs  TEXT[] NOT NULL DEFAULT '{}',
  category_tags         TEXT[] NOT NULL DEFAULT '{}',
  source_urls           TEXT[] NOT NULL DEFAULT '{}',
  verified_at           DATE,
  status                TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'draft', 'archived')),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT curated_pages_kind_slug_key UNIQUE (kind, slug)
);

COMMENT ON TABLE curated_pages IS '상황별 가이드·제도 비교 본문 — 웹이 읽고 gov-data MCP(curated_*)가 점검·갱신한다';
COMMENT ON COLUMN curated_pages.payload IS '본문 나머지(JSON). guide: steps·documents·faqs·official·color / compare: table·overlap·choose 등';
COMMENT ON COLUMN curated_pages.verified_at IS '내용 확인일. 웹 표시 + curated_stale() 가 경과(기본 30일)로 잡는 기준';

-- 사이트가 읽는 조건: kind + status, 그리고 오래된 순 점검
CREATE INDEX IF NOT EXISTS idx_curated_pages_kind_status ON curated_pages (kind, status);
CREATE INDEX IF NOT EXISTS idx_curated_pages_verified ON curated_pages (verified_at ASC NULLS FIRST);

-- updated_at 자동 갱신 (MCP 가 일부러 값을 보내지 않아도 바뀐 시각이 남는다)
CREATE OR REPLACE FUNCTION curated_pages_touch() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_curated_pages_touch ON curated_pages;
CREATE TRIGGER trg_curated_pages_touch
  BEFORE UPDATE ON curated_pages
  FOR EACH ROW EXECUTE FUNCTION curated_pages_touch();

-- 시드: pipeline/sql/seed/curated_pages.json (web/lib/guides.ts·lib/compares.ts 에서 tools/export_curated_seed.mjs 로 만든다)
--   gov-data MCP: curated_seed(dry_run=True) 로 건수 확인 → curated_seed(dry_run=False)
