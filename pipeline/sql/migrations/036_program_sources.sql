-- 036: program_sources — 원문 전문 저장본 (첨부에서 뽑은 본문을 자르지 않고, 조각으로 나눠 둔다)
--
-- 왜 필요한가 (2026-12-08)
--   지금까지 첨부 본문은 저장하지 않고 2차 가공 대기열을 만들 때마다 내려받았고, 파일 2개·파일당 12,000자·
--   합계 20,000자에서 잘랐다. 긴 공고문(별표·붙임·정정)은 뒤쪽을 AI 가 보지 못한 채 해설을 썼다.
--   이제 전문을 이 표에 저장하고, AI 는 조각(15,000자)으로 끊어 끝까지 읽은 뒤 쓴다. 조각마다 확인표(receipt)가
--   붙고, 저장 도구는 모든 조각의 확인표가 순서대로 왔을 때만 받는다.
--   MCP(staging_next·guide_next·guide_detail_next·refine_source) · 피클 대기열(Actions export-pending) ·
--   클라우드 SQL(skills/gov-refine-cloud) 세 경로가 **같은 행**을 읽는다.
--
-- 이 파일이 만드는 것 (여러 번 실행해도 안전 — 새 표 하나뿐이고 기존 표는 건드리지 않는다)
--   program_sources: program_staging 과 같은 키(source, source_id). 공개 글(programs)도 같은 키로 찾는다.
--     parts     [{n, receipt, text}] — 전문을 조각으로 나눈 것. 이어 붙이면 전문이다.
--               전문 = 대기열에서 8,000자로 잘리는 긴 원문 칸 전체 + 첨부 본문 전체([파일명] 으로 파일을 가른다)
--     receipts  ["…", …] — parts 의 receipt 만 순서대로. 저장 전 검사와 클라우드 SQL 의 조건절이 이 칸을 본다
--     meta      [{name, chars, ok, full, truncated?, warning?}] — 파일별 결과. 못 읽은 파일도 ok=false 로 남는다
--     chars     전문 글자 수 (대기열의 글자 수 예산에 쓴다)
--     basis     무엇을 읽은 저장본인지의 지문(서식 주소 목록 + 긴 원문 칸). 달라지면 코드가 다시 읽어 덮어쓴다
--     refill    공개 글인데 AI 가 이 전문을 아직 끝까지 읽고 다시 쓰지 않았다 — 리필 ② 대상.
--               저장이 확인표 검사를 통과하면 false 로 내려간다
--
-- 이 마이그레이션을 실행하지 않은 DB 에서도 코드는 돈다 — "저장본 없음"으로 다뤄 그때그때 내려받고,
-- 확인표 검사와 리필(source-refill·requeue_published(reason="full_source"))만 건너뛴다.
--
-- 적용 방법: Supabase Dashboard → SQL Editor 에 이 파일을 붙여 넣고 실행한다.
--   실행 확인:  select count(*) from public.program_sources;   -- 0 (리필이 돌면 늘어난다)
--   되돌리기:   drop table if exists public.program_sources;   -- 저장본만 사라진다(다시 내려받으면 된다)

CREATE TABLE IF NOT EXISTS public.program_sources (
  source      TEXT        NOT NULL,
  source_id   TEXT        NOT NULL,
  parts       JSONB       NOT NULL DEFAULT '[]'::jsonb,
  receipts    JSONB       NOT NULL DEFAULT '[]'::jsonb,
  meta        JSONB       NOT NULL DEFAULT '[]'::jsonb,
  chars       INTEGER     NOT NULL DEFAULT 0,
  basis       TEXT        NOT NULL DEFAULT '',
  refill      BOOLEAN     NOT NULL DEFAULT FALSE,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (source, source_id)
);

-- service_role 만 접근 (anon/authenticated 차단) — program_staging 과 같다. 정책을 만들지 않는다.
ALTER TABLE public.program_sources ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE  public.program_sources          IS '원문 전문 저장본 — 첨부 본문 전체를 조각으로 (2026-12-08). 키는 program_staging 과 같다';
COMMENT ON COLUMN public.program_sources.parts    IS '[{n, receipt, text}] 전문을 15,000자 조각으로 나눈 것 — 이어 붙이면 전문';
COMMENT ON COLUMN public.program_sources.receipts IS 'parts 의 receipt 만 순서대로 — 저장 전 검사(모든 조각을 읽었는가)에 쓴다';
COMMENT ON COLUMN public.program_sources.meta     IS '[{name, chars, ok, full, truncated?, warning?}] 파일별 결과';
COMMENT ON COLUMN public.program_sources.basis    IS '읽은 대상의 지문(서식 주소 목록 + 긴 원문 칸) — 달라지면 다시 읽는다';
COMMENT ON COLUMN public.program_sources.refill   IS '공개 글인데 AI 가 이 전문을 아직 끝까지 읽고 다시 쓰지 않았다 (리필 ② 대상)';
