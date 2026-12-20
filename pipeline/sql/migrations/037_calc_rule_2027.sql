-- 037: 계산기 법정 수치(calc_rule)를 2027년 값으로 — 8개 계산기 행을 시드(pipeline/sql/seed/curated_pages.json)와 맞춘다.
--
-- 왜: 운영 DB 의 calc_rule 행에는 2026년 값(year: 2026)이 들어 있다. 2027년 전환 PR 부터 웹은 year 가 코드보다
--     작은 행을 지난 해 값으로 보고 무시한다(lib/calc-rules.ts isStaleCalcPayload) — 그래서 이 SQL 을 안 돌려도
--     화면은 2027년 코드 값으로 계산한다. 다만 DB 를 그대로 두면 "DB 만 고쳐서 배포 없이 반영"이 안 되므로,
--     PR 머지 뒤 이 파일을 한 번 실행해 DB 를 2027년 값으로 맞춰 둔다.
--
--     바뀐 값(2026-12-20 확인, 출처는 lib/calc-rules.ts 머리말)
--      · unemployment    최저시급 10,320 → 10,700 (상한 68,100 은 시행령 개정 전이라 그대로)
--      · health-insurance 장기요양 13.14% → 13.90%, 국민연금 9.5% → 10% (건강보험 7.19% 동결, 고용 0.9% 그대로)
--      · welfare          2027년 기준 중위소득 (4인 6,929,885원), 장기요양 13.90%
--      · 나머지(parental-leave·basic-pension·jeonse-loan·severance)는 year 만 2027 (값은 2027년 고시 전이라 그대로)
--      · earned-income    year 칸이 없는 규칙 — 값 그대로 (2026년 귀속·2027년 신청분 기준이 같다)
--
-- 실행: Supabase 대시보드 → SQL Editor 에 붙여 넣고 실행. 여러 번 실행해도 결과가 같다.
-- 시드 원본을 고쳤으면: node tools/export_curated_seed.mjs → 이 파일 다시 생성.

INSERT INTO curated_pages
  (kind, slug, title, short, description, keywords, payload, linked_program_slugs, category_tags, source_urls, verified_at, status)
VALUES
  ('calc_rule', 'unemployment', '실업급여(구직급여) 법정 수치', '최저임금·구직급여 상한·하한·수급일수', '실업급여 계산기가 쓰는 법정 수치 — 최저시급, 구직급여 하루 상한, 평균임금 대비 지급률, 하한률, 피보험기간별 수급일수.', '{}'::text[], '{"year":2027,"minWageHourly":10700,"dailyUpper":68100,"rate":0.6,"lowerRate":0.8,"benefitDays":[[1,120,120],[3,150,180],[5,180,210],[10,210,240],[null,240,270]]}'::jsonb, '{}'::text[], '{}'::text[], ARRAY['https://www.minimumwage.go.kr', 'https://www.work24.go.kr']::text[], '2026-12-20', 'published'),
  ('calc_rule', 'parental-leave', '육아휴직 급여 법정 수치', '월별 지급률·상한·하한·최대 기간', '육아휴직 급여 계산기가 쓰는 법정 수치 — 구간별 지급률과 상한, 최소 지급액, 6+6 부모육아휴직제 상한, 최대 기간.', '{}'::text[], '{"year":2027,"lower":700000,"standard":[{"period":"1~3개월","rate":1,"upper":2500000,"lower":700000},{"period":"4~6개월","rate":1,"upper":2000000,"lower":700000},{"period":"7개월~","rate":0.8,"upper":1600000,"lower":700000}],"both":[{"period":"1개월","rate":1,"upper":2000000,"lower":700000},{"period":"2개월","rate":1,"upper":2500000,"lower":700000},{"period":"3개월","rate":1,"upper":3000000,"lower":700000},{"period":"4개월","rate":1,"upper":3500000,"lower":700000},{"period":"5개월","rate":1,"upper":4000000,"lower":700000},{"period":"6개월","rate":1,"upper":4500000,"lower":700000}],"maxMonths":12,"maxMonthsExtended":18}'::jsonb, '{}'::text[], '{}'::text[], ARRAY['https://www.work24.go.kr', 'https://www.moel.go.kr']::text[], '2026-12-20', 'published'),
  ('calc_rule', 'health-insurance', '4대 보험 요율', '건강보험·장기요양·고용보험·국민연금 요율과 기준소득월액', '건강보험료 계산기가 쓰는 요율 — 건강보험료율, 장기요양보험료율, 고용보험 근로자 부담, 국민연금 요율과 기준소득월액 상·하한.', '{}'::text[], '{"year":2027,"health":0.0719,"longTermOfHealth":0.139,"employWorker":0.009,"pension":0.1,"pensionFloor":410000,"pensionCap":6590000}'::jsonb, '{}'::text[], '{}'::text[], ARRAY['https://www.nhis.or.kr']::text[], '2026-12-20', 'published'),
  ('calc_rule', 'earned-income', '근로장려금 산정 기준', '가구유형별 소득·재산 기준과 최대 지급액', '근로장려금 계산기가 쓰는 기준 — 가구유형별 총소득 기준금액·최대 지급액·점증/평탄/점감 구간, 재산 상한과 감액률, 최소 지급 규칙.', '{}'::text[], '{"incomeCap":{"single":22000000,"singleEarner":32000000,"dual":44000000},"maxAmount":{"single":1650000,"singleEarner":2850000,"dual":3300000},"riseEnd":{"single":4000000,"singleEarner":7000000,"dual":8000000},"flatEnd":{"single":9000000,"singleEarner":14000000,"dual":17000000},"assetCap":240000000,"assetCutStart":170000000,"assetCutRate":0.5,"lateRate":0.95,"minAmount":15000,"riseFloor":100000,"fallFloor":30000}'::jsonb, '{}'::text[], '{}'::text[], ARRAY['https://www.nts.go.kr']::text[], '2026-11-18', 'published'),
  ('calc_rule', 'basic-pension', '기초연금 기준', '기준연금액·선정기준액·소득환산율', '기초연금 계산기가 쓰는 기준 — 2026년 기준연금액과 선정기준액, 근로소득 공제, 금융재산 공제, 재산의 소득환산율, 지역별 기본재산액, 감액률.', '{}'::text[], '{"year":2027,"amountYear":2026,"baseAmount":349700,"coupleRate":0.8,"selectSingle":2470000,"selectCouple":3952000,"workDeduction":1160000,"workRate":0.7,"financialDeduction":20000000,"conversionRate":0.04,"baseProperty":{"metro":135000000,"city":85000000,"rural":72500000},"antiInversionSingle":0.1,"antiInversionCouple":0.2,"pensionLinkStart":1.5}'::jsonb, '{}'::text[], '{}'::text[], ARRAY['https://www.mohw.go.kr', 'https://www.bokjiro.go.kr']::text[], '2026-11-18', 'published'),
  ('calc_rule', 'welfare', '기준 중위소득·급여 선정기준', '가구원수별 기준 중위소득과 생계·의료·주거·교육급여 기준', '복지 자격 진단 계산기가 쓰는 기준 — 가구원수별 기준 중위소득(1~7인)과 8인 이상 증가분, 급여별 선정기준(%), 건강보험료 역산에 쓰는 근로자 부담률·장기요양보험료율.', '{}'::text[], '{"year":2027,"baseMonthlyIncome":{"1":2736042,"2":4480645,"3":5718091,"4":6929885,"5":8063019,"6":9129201,"7":10152665},"householdIncrement":1023464,"benefitThresholds":{"생계급여":32,"의료급여":40,"주거급여":48,"교육급여":50},"healthInsuranceWorkerRate":0.03595,"longTermCareRate":0.139}'::jsonb, '{}'::text[], '{}'::text[], ARRAY['https://www.mohw.go.kr', 'https://www.bokjiro.go.kr']::text[], '2026-12-20', 'published'),
  ('calc_rule', 'jeonse-loan', '전세자금대출 금리·한도', '버팀목·청년·신혼부부·신생아 특례 조건과 금리 구간', '전세대출 계산기가 쓰는 기준 — 상품별 소득·보증금·한도·LTV, 소득·보증금 구간별 기본금리, 지방 금리 인하폭, 청년 나이와 순자산 상한.', '{}'::text[], '{"year":2027,"localDiscount":0.002,"netAssetCap":345000000,"youthAgeMin":19,"youthAgeMax":34,"products":{"general":{"name":"버팀목 전세자금(일반)","incomeCap":50000000,"incomeCapTwoKids":60000000,"incomeCapNewlywed":75000000,"limit":{"capital":120000000,"local":80000000},"limitNewlywed":{"capital":250000000,"local":160000000},"depositCap":{"capital":300000000,"local":200000000},"depositCapNewlywed":{"capital":400000000,"local":300000000},"ltv":0.7,"ltvNewlywed":0.8},"youth":{"name":"청년전용 버팀목","incomeCap":50000000,"incomeCapTwoKids":60000000,"incomeCapNewlywed":75000000,"limit":{"capital":150000000,"local":150000000},"limitNewlywed":null,"depositCap":{"capital":300000000,"local":300000000},"depositCapNewlywed":null,"ltv":0.8,"ltvNewlywed":0.8},"newlywed":{"name":"신혼부부전용 전세자금","incomeCap":75000000,"incomeCapTwoKids":75000000,"incomeCapNewlywed":75000000,"limit":{"capital":250000000,"local":160000000},"limitNewlywed":null,"depositCap":{"capital":400000000,"local":300000000},"depositCapNewlywed":null,"ltv":0.8,"ltvNewlywed":0.8},"newborn":{"name":"신생아 특례 버팀목","incomeCap":130000000,"incomeCapTwoKids":130000000,"incomeCapNewlywed":130000000,"limit":{"capital":240000000,"local":240000000},"limitNewlywed":null,"depositCap":{"capital":500000000,"local":400000000},"depositCapNewlywed":null,"ltv":0.8,"ltvNewlywed":0.8}},"incomeBrackets":{"general":[{"upTo":20000000,"base":2.5},{"upTo":40000000,"base":2.7},{"upTo":60000000,"base":3},{"upTo":null,"base":3.3}],"youth":[{"upTo":20000000,"base":2.2},{"upTo":40000000,"base":2.5},{"upTo":60000000,"base":2.9},{"upTo":null,"base":3.3}],"newlywed":[{"upTo":20000000,"base":1.9},{"upTo":40000000,"base":2.2},{"upTo":60000000,"base":2.6},{"upTo":null,"base":3}],"newborn":[{"upTo":20000000,"base":1.3},{"upTo":40000000,"base":1.6},{"upTo":60000000,"base":1.9},{"upTo":75000000,"base":2.2},{"upTo":100000000,"base":2.55},{"upTo":130000000,"base":2.9},{"upTo":150000000,"base":3.25},{"upTo":170000000,"base":3.6},{"upTo":null,"base":4}]},"depositBrackets":{"general":[50000000,100000000,null],"youth":[null],"newlywed":[50000000,100000000,150000000,null],"newborn":[50000000,100000000,150000000,null]}}'::jsonb, '{}'::text[], '{}'::text[], ARRAY['https://nhuf.molit.go.kr']::text[], '2026-11-18', 'published'),
  ('calc_rule', 'severance', '퇴직금 기준연도', '퇴직금·퇴직소득세 계산기의 기준연도', '퇴직금 계산기 화면에 쓰는 기준연도. 공제·세율표는 소득세법 개정 시 코드(lib/calc-rules.ts)를 고쳐야 한다.', '{}'::text[], '{"year":2027}'::jsonb, '{}'::text[], '{}'::text[], ARRAY['https://www.moel.go.kr', 'https://www.nts.go.kr']::text[], '2026-12-20', 'published')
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

-- 확인: 8행, year 가 2027 (earned-income 은 year 없음)
-- SELECT slug, verified_at, payload->>'year' AS year FROM curated_pages WHERE kind='calc_rule' ORDER BY slug;
