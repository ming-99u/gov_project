-- 022: 상세 페이지 인터랙티브 칸 — 자주 막히는 함정 · 전년 대비 바뀐 기준 · 내 조건 자가진단 · 서류 체크리스트.
--
-- 지금까지는 해설(programs.guide, 021 이전부터 jsonb)에 mistakes·checklist·documents 를 담아 화면에 글로만 보여 줬다.
-- 이번에 붙는 칸은 화면에서 **눌러서 답하는** 위젯의 재료라서, 목록 조회·점검(gov_data 의 guide_next·curated_stale)에서
-- jsonb 안을 뒤지지 않고 바로 읽을 수 있게 컬럼으로도 둔다. 값은 2차 가공이 채운다 (docs/refine-rules.md 6항).
--
-- 모양 (모두 JSONB 배열, 비어 있으면 NULL — 빈 배열을 넣지 않는다):
--   pitfalls         → [{ "title": "소득 기준을 총소득으로 오해", "detail": "…" }]           최대 3개 (탈락 사유 TOP 3)
--   year_changes     → [{ "item": "최저임금", "before": "10,030원", "after": "10,320원", "note": "…" }]  최대 5개
--   self_check_items → ["만 19~34세인가요?", "…"]                                            최대 6개 (예/아니오 문항)
--   checklist_docs   → ["주민등록등본 1통", "…"]                                             최대 12개 (준비서류)
--
-- 안전장치: 웹(lib/detail-blocks.ts)은 컬럼 → guide(jsonb) → 원문 요약 순으로 되돌아가고, 컬럼이 없어도 그대로 뜬다.
-- gov_data MCP 도 이 컬럼이 없는 DB(이 마이그레이션 전)에서는 컬럼만 빼고 저장하고 결과에 남긴다 — 저장이 막히지 않는다.

ALTER TABLE programs ADD COLUMN IF NOT EXISTS pitfalls         JSONB;
ALTER TABLE programs ADD COLUMN IF NOT EXISTS year_changes     JSONB;
ALTER TABLE programs ADD COLUMN IF NOT EXISTS self_check_items JSONB;
ALTER TABLE programs ADD COLUMN IF NOT EXISTS checklist_docs   JSONB;

-- 배열만 받는다 (객체·문자열이 들어오면 화면 파서가 조용히 버리지만, DB 에서 한 번 더 막아 둔다)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programs_pitfalls_array_chk') THEN
    ALTER TABLE programs ADD CONSTRAINT programs_pitfalls_array_chk
      CHECK (pitfalls IS NULL OR jsonb_typeof(pitfalls) = 'array');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programs_year_changes_array_chk') THEN
    ALTER TABLE programs ADD CONSTRAINT programs_year_changes_array_chk
      CHECK (year_changes IS NULL OR jsonb_typeof(year_changes) = 'array');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programs_self_check_items_array_chk') THEN
    ALTER TABLE programs ADD CONSTRAINT programs_self_check_items_array_chk
      CHECK (self_check_items IS NULL OR jsonb_typeof(self_check_items) = 'array');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programs_checklist_docs_array_chk') THEN
    ALTER TABLE programs ADD CONSTRAINT programs_checklist_docs_array_chk
      CHECK (checklist_docs IS NULL OR jsonb_typeof(checklist_docs) = 'array');
  END IF;
END $$;

COMMENT ON COLUMN programs.pitfalls IS '자주 막히는 함정·탈락 사유 TOP 3 (JSONB 배열 {title, detail}). 웹 /post/[slug] 의 함정 블록, 없으면 guide.mistakes 로 대체';
COMMENT ON COLUMN programs.year_changes IS '전년 대비 바뀐 기준 (JSONB 배열 {item, before, after, note?}). 웹 /post/[slug] 의 기준 변경 블록';
COMMENT ON COLUMN programs.self_check_items IS '내 조건 3초 자가진단 문항 (JSONB 배열 문자열, 예/아니오). 없으면 guide.checklist·elig_* 로 대체';
COMMENT ON COLUMN programs.checklist_docs IS '서류 준비 체크리스트 항목 (JSONB 배열 문자열). 없으면 guide.documents 로 대체';
