-- 034: 계산기 법정 수치(calc_rule) 시드 — 남은 7개 계산기를 한 번에 채운다.
--
-- 왜: 지금 DB(curated_pages)에는 kind='calc_rule' 이 welfare 하나뿐이다(PR #117). 나머지 7개는
--     웹이 코드 기본값(lib/calc-rules.ts)으로 계산하고 있어, 1월 고시처럼 값이 바뀔 때 DB 만 고쳐서
--     배포 없이 반영할 수가 없다. 이 SQL 은 그 7행을 시드(pipeline/sql/seed/curated_pages.json) 값으로 넣는다.
--
--     · unemployment    실업급여 — 최저시급·구직급여 상한·지급률·수급일수
--     · parental-leave  육아휴직 — 구간별 지급률·상한·하한, 6+6 부모육아휴직제, 최대 기간
--     · health-insurance 4대 보험 — 건강보험·장기요양·고용·국민연금 요율, 기준소득월액 상·하한
--     · earned-income   근로장려금 — 가구유형별 소득·재산 기준, 최대 지급액, 감점률
--     · basic-pension   기초연금 — 기준연금액·선정기준액·소득환산율·지역별 기본재산액
--     · jeonse-loan     전세대출 — 상품별 한도·LTV, 소득·보증금 구간별 금리
--     · severance       퇴직금 — 기준연도만 (공제·세율표는 코드)
--
--     welfare 는 넣지 않는다 — 이미 DB 에 2026년 고시 값으로 들어 있고, 여기서 시드 값으로 덮으면
--     DB 에서 직접 고친 최신 값이 사라질 수 있다. 청약 가점(apartment)은 법정 수치 표가 없어 calc_rule 이 없다.
--
-- 실행: Supabase 대시보드 → SQL Editor 에 이 파일을 붙여 넣고 실행한다. 여러 번 실행해도 결과가 같다
--       (같은 kind·slug 는 시드 값으로 덮어쓴다 — curated_seed(dry_run=False) 와 같은 동작).
--       실행 뒤 앱에서 `/calculator/<slug>` 를 열어 값이 그대로인지, 5분(ISR) 뒤 DB 값이 쓰이는지 본다.
--       확인 방법: UPDATE curated_pages SET payload = payload || '{"dailyUpper": 70000}'::jsonb
--                  WHERE kind='calc_rule' AND slug='unemployment';  → 5분 뒤 계산기 상한이 70,000원인지.
--
-- 시드 원본을 고쳤으면: node tools/export_curated_seed.mjs → 이 파일 다시 생성(또는 gov-data MCP `curated_seed`).

INSERT INTO curated_pages
  (kind, slug, title, short, description, keywords, payload, linked_program_slugs, category_tags, source_urls, verified_at, status)
VALUES
  ('calc_rule', 'unemployment', '실업급여(구직급여) 법정 수치', '최저임금·구직급여 상한·하한·수급일수', '실업급여 계산기가 쓰는 법정 수치 — 최저시급, 구직급여 하루 상한, 평균임금 대비 지급률, 하한률, 피보험기간별 수급일수.', '{}'::text[], '{"year":2026,"minWageHourly":10320,"dailyUpper":68100,"rate":0.6,"lowerRate":0.8,"benefitDays":[[1,120,120],[3,150,180],[5,180,210],[10,210,240],[null,240,270]]}'::jsonb, '{}'::text[], '{}'::text[], ARRAY['https://www.minimumwage.go.kr', 'https://www.work24.go.kr']::text[], '2026-11-05', 'published'),
  ('calc_rule', 'parental-leave', '육아휴직 급여 법정 수치', '월별 지급률·상한·하한·최대 기간', '육아휴직 급여 계산기가 쓰는 법정 수치 — 구간별 지급률과 상한, 최소 지급액, 6+6 부모육아휴직제 상한, 최대 기간.', '{}'::text[], '{"year":2026,"lower":700000,"standard":[{"period":"1~3개월","rate":1,"upper":2500000,"lower":700000},{"period":"4~6개월","rate":1,"upper":2000000,"lower":700000},{"period":"7개월~","rate":0.8,"upper":1600000,"lower":700000}],"both":[{"period":"1개월","rate":1,"upper":2000000,"lower":700000},{"period":"2개월","rate":1,"upper":2500000,"lower":700000},{"period":"3개월","rate":1,"upper":3000000,"lower":700000},{"period":"4개월","rate":1,"upper":3500000,"lower":700000},{"period":"5개월","rate":1,"upper":4000000,"lower":700000},{"period":"6개월","rate":1,"upper":4500000,"lower":700000}],"maxMonths":12,"maxMonthsExtended":18}'::jsonb, '{}'::text[], '{}'::text[], ARRAY['https://www.work24.go.kr', 'https://www.moel.go.kr']::text[], '2026-11-05', 'published'),
  ('calc_rule', 'health-insurance', '4대 보험 요율', '건강보험·장기요양·고용보험·국민연금 요율과 기준소득월액', '건강보험료 계산기가 쓰는 요율 — 건강보험료율, 장기요양보험료율, 고용보험 근로자 부담, 국민연금 요율과 기준소득월액 상·하한.', '{}'::text[], '{"year":2026,"health":0.0719,"longTermOfHealth":0.1314,"employWorker":0.009,"pension":0.095,"pensionFloor":410000,"pensionCap":6590000}'::jsonb, '{}'::text[], '{}'::text[], ARRAY['https://www.nhis.or.kr']::text[], '2026-11-05', 'published'),
  ('calc_rule', 'earned-income', '근로장려금 산정 기준', '가구유형별 소득·재산 기준과 최대 지급액', '근로장려금 계산기가 쓰는 기준 — 가구유형별 총소득 기준금액·최대 지급액·점증/평탄/점감 구간, 재산 상한과 감액률, 최소 지급 규칙.', '{}'::text[], '{"incomeCap":{"single":22000000,"singleEarner":32000000,"dual":44000000},"maxAmount":{"single":1650000,"singleEarner":2850000,"dual":3300000},"riseEnd":{"single":4000000,"singleEarner":7000000,"dual":8000000},"flatEnd":{"single":9000000,"singleEarner":14000000,"dual":17000000},"assetCap":240000000,"assetCutStart":170000000,"assetCutRate":0.5,"lateRate":0.95,"minAmount":15000,"riseFloor":100000,"fallFloor":30000}'::jsonb, '{}'::text[], '{}'::text[], ARRAY['https://www.nts.go.kr']::text[], '2026-11-18', 'published'),
  ('calc_rule', 'basic-pension', '기초연금 기준', '기준연금액·선정기준액·소득환산율', '기초연금 계산기가 쓰는 기준 — 2026년 기준연금액과 선정기준액, 근로소득 공제, 금융재산 공제, 재산의 소득환산율, 지역별 기본재산액, 감액률.', '{}'::text[], '{"year":2026,"baseAmount":349700,"coupleRate":0.8,"selectSingle":2470000,"selectCouple":3952000,"workDeduction":1160000,"workRate":0.7,"financialDeduction":20000000,"conversionRate":0.04,"baseProperty":{"metro":135000000,"city":85000000,"rural":72500000},"antiInversionSingle":0.1,"antiInversionCouple":0.2,"pensionLinkStart":1.5}'::jsonb, '{}'::text[], '{}'::text[], ARRAY['https://www.mohw.go.kr', 'https://www.bokjiro.go.kr']::text[], '2026-11-18', 'published'),
  ('calc_rule', 'jeonse-loan', '전세자금대출 금리·한도', '버팀목·청년·신혼부부·신생아 특례 조건과 금리 구간', '전세대출 계산기가 쓰는 기준 — 상품별 소득·보증금·한도·LTV, 소득·보증금 구간별 기본금리, 지방 금리 인하폭, 청년 나이와 순자산 상한.', '{}'::text[], '{"year":2026,"localDiscount":0.002,"netAssetCap":345000000,"youthAgeMin":19,"youthAgeMax":34,"products":{"general":{"name":"버팀목 전세자금(일반)","incomeCap":50000000,"incomeCapTwoKids":60000000,"incomeCapNewlywed":75000000,"limit":{"capital":120000000,"local":80000000},"limitNewlywed":{"capital":250000000,"local":160000000},"depositCap":{"capital":300000000,"local":200000000},"depositCapNewlywed":{"capital":400000000,"local":300000000},"ltv":0.7,"ltvNewlywed":0.8},"youth":{"name":"청년전용 버팀목","incomeCap":50000000,"incomeCapTwoKids":60000000,"incomeCapNewlywed":75000000,"limit":{"capital":150000000,"local":150000000},"limitNewlywed":null,"depositCap":{"capital":300000000,"local":300000000},"depositCapNewlywed":null,"ltv":0.8,"ltvNewlywed":0.8},"newlywed":{"name":"신혼부부전용 전세자금","incomeCap":75000000,"incomeCapTwoKids":75000000,"incomeCapNewlywed":75000000,"limit":{"capital":250000000,"local":160000000},"limitNewlywed":null,"depositCap":{"capital":400000000,"local":300000000},"depositCapNewlywed":null,"ltv":0.8,"ltvNewlywed":0.8},"newborn":{"name":"신생아 특례 버팀목","incomeCap":130000000,"incomeCapTwoKids":130000000,"incomeCapNewlywed":130000000,"limit":{"capital":240000000,"local":240000000},"limitNewlywed":null,"depositCap":{"capital":500000000,"local":400000000},"depositCapNewlywed":null,"ltv":0.8,"ltvNewlywed":0.8}},"incomeBrackets":{"general":[{"upTo":20000000,"base":2.5},{"upTo":40000000,"base":2.7},{"upTo":60000000,"base":3},{"upTo":null,"base":3.3}],"youth":[{"upTo":20000000,"base":2.2},{"upTo":40000000,"base":2.5},{"upTo":60000000,"base":2.9},{"upTo":null,"base":3.3}],"newlywed":[{"upTo":20000000,"base":1.9},{"upTo":40000000,"base":2.2},{"upTo":60000000,"base":2.6},{"upTo":null,"base":3}],"newborn":[{"upTo":20000000,"base":1.3},{"upTo":40000000,"base":1.6},{"upTo":60000000,"base":1.9},{"upTo":75000000,"base":2.2},{"upTo":100000000,"base":2.55},{"upTo":130000000,"base":2.9},{"upTo":150000000,"base":3.25},{"upTo":170000000,"base":3.6},{"upTo":null,"base":4}]},"depositBrackets":{"general":[50000000,100000000,null],"youth":[null],"newlywed":[50000000,100000000,150000000,null],"newborn":[50000000,100000000,150000000,null]}}'::jsonb, '{}'::text[], '{}'::text[], ARRAY['https://nhuf.molit.go.kr']::text[], '2026-11-18', 'published'),
  ('calc_rule', 'severance', '퇴직금 기준연도', '퇴직금·퇴직소득세 계산기의 기준연도', '퇴직금 계산기 화면에 쓰는 기준연도. 공제·세율표는 소득세법 개정 시 코드(lib/calc-rules.ts)를 고쳐야 한다.', '{}'::text[], '{"year":2026}'::jsonb, '{}'::text[], '{}'::text[], ARRAY['https://www.moel.go.kr', 'https://www.nts.go.kr']::text[], '2026-11-05', 'published')
ON CONFLICT (kind, slug) DO UPDATE SET
  title = EXCLUDED.title,
  short = EXCLUDED.short,
  description = EXCLUDED.description,
  keywords = EXCLUDED.keywords,
  payload = EXCLUDED.payload,
  linked_program_slugs = EXCLUDED.linked_program_slugs,
  category_tags = EXCLUDED.category_tags,
  source_urls = EXCLUDED.source_urls,
  verified_at = EXCLUDED.verified_at,
  status = EXCLUDED.status,
  updated_at = now();

-- 확인: 8행(welfare + 이번 7개)이 나와야 한다.
-- SELECT slug, verified_at, jsonb_object_keys(payload) AS k FROM curated_pages WHERE kind='calc_rule' ORDER BY slug;
