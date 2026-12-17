-- ============================================================
-- fix_1217_regions.sql  (2026-12-17 점검 — 데이터 보정, 스키마 변경 없음)
--
-- 왜 필요한가:
--   ① `4대궁·종묘·조선왕릉 무료 관람`(국가유산청, 상시·전국)이 소관기관명 '국가유산청' 안의
--      '산청' 이 산청군으로 읽혀 **경남 산청군** 으로 공개됐다.
--      상세 설명·지역 칸·breadcrumb·/region/경남/산청군 에까지 잘못 노출됐다.
--   ② `광주 독립유공자 의료비 본인부담금 지원`(전남광주통합특별시 소관, 대상 "광주 거주…")이
--      시군구가 비어 **전남** 으로만 공개돼 /region/광주 · region=광주 필터에서 빠졌다.
--
-- 고치는 것:
--   · programs 의 두 행(지역·시군구)
--   · program_staging.normalized 의 같은 두 건 — 다음 반영에서 옛 지역이 되돌아오지 않게
--
-- 코드도 함께 고쳤다(PR): normalize.national_scheme(provider=)·region(hints)·gov24.to_normalized·
--   pipeline.repair_national_regions() 가 매일 수집 뒤 같은 판정으로 보정한다.
--
-- 실행: Supabase SQL Editor 에서 한 번. 여러 번 돌려도 결과는 같다(이미 고친 행은 조건에 걸리지 않음).
-- slug 는 건드리지 않는다 — 주소가 바뀌면 검색·AI 가 물고 있던 링크가 404 가 된다.
-- ============================================================

BEGIN;

-- ① 4대궁·종묘·조선왕릉 무료 관람 — 국가유산청 전국 사업 (gov24:155000000015)
--    slug: 4대궁-종묘-조선왕릉-무료-관람-만-24세-이하-만-65세-이상-등-f8ead554
UPDATE programs SET region = '전국', district = ''
 WHERE source = 'gov24' AND source_id = '155000000015'
   AND (region IS DISTINCT FROM '전국' OR district IS DISTINCT FROM '');

UPDATE program_staging
   SET normalized = jsonb_set(jsonb_set(normalized, '{region}', to_jsonb('전국'::text)), '{district}', to_jsonb(''::text))
 WHERE source = 'gov24' AND source_id = '155000000015'
   AND (normalized->>'region' IS DISTINCT FROM '전국' OR COALESCE(normalized->>'district', '') <> '');

-- ② 광주 독립유공자 의료비 본인부담금 지원 — 전남광주통합특별시 광주 사업 (gov24:629000000798)
--    slug: 광주-독립유공자-의료비-본인부담금-지원-연-100만원-이내-3aaf1fb6
UPDATE programs SET region = '광주', district = ''
 WHERE source = 'gov24' AND source_id = '629000000798'
   AND (region IS DISTINCT FROM '광주' OR district IS DISTINCT FROM '');

UPDATE program_staging
   SET normalized = jsonb_set(jsonb_set(normalized, '{region}', to_jsonb('광주'::text)), '{district}', to_jsonb(''::text))
 WHERE source = 'gov24' AND source_id = '629000000798'
   AND (normalized->>'region' IS DISTINCT FROM '광주' OR COALESCE(normalized->>'district', '') <> '');

COMMIT;

-- 확인용 (실행 뒤 눈으로 볼 때)
-- SELECT source_id, name, region, district FROM programs WHERE source_id IN ('155000000015', '629000000798');
