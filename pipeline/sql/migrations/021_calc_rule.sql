-- 021: curated_pages.kind 에 'calc_rule'(계산기 법정 수치) 추가.
--
-- 020_curated_pages.sql 은 kind CHECK 를 ('guide', 'compare') 로 만들었다. 계산기 법정 수치도 같은 표에서
-- 갱신하기로 하면서 'calc_rule' 이 필요해졌다. 020 을 **이미 적용한 DB** 를 위해 제약을 다시 건다.
-- (새 DB 는 020 이 이미 세 칸으로 만들지만, 다시 걸어도 결과가 같아 안전하다 — 두 번 실행해도 된다.)
--
-- calc_rule 행의 slug 는 /calculator/<slug> 이고 payload 는 lib/calc-rules.ts DEFAULT_CALC_RULES 와 같은 모양의
-- '덮어쓸 칸' 이다. 웹은 이 값을 기본값에 병합해 5분(ISR) 뒤 새 수치로 계산한다. 없으면 기본값 그대로다.

ALTER TABLE curated_pages DROP CONSTRAINT IF EXISTS curated_pages_kind_check;
ALTER TABLE curated_pages
  ADD CONSTRAINT curated_pages_kind_check CHECK (kind IN ('guide', 'compare', 'calc_rule'));

COMMENT ON TABLE curated_pages IS '상황별 가이드·제도 비교 본문 + 계산기 법정 수치(calc_rule) — 웹이 읽고 gov-data MCP(curated_*)가 점검·갱신한다';
