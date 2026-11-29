-- ============================================================
-- 029_fix_local_region.sql  (데이터 보정 — 스키마 변경 없음)
--
-- 왜 필요한가 (2026-11-29 점검):
--   일부 지자체 사업이 출처에서 관할 시·도를 비워 보내 '전국'으로 실렸다.
--   카드·상세에 "지역: 전국" 으로 보이고, 해당 시·도/시·군·구 페이지와 지역 지도 집계에서는 빠졌다.
--   이름·지원대상이 이미 어느 지역 사업인지 말하고 있는 6건만 고친다.
--
-- 어떻게 찾나:
--   programs.slug 는 처음 공개할 때 원문 이름으로 만들어 고정된다(이름을 고쳐도 slug 는 그대로).
--   그래서 제목을 다듬은 뒤에도 이 slug 로 같은 행을 찾을 수 있다.
--
-- 다시 수집되면 되돌아갈 수 있다:
--   region 은 1차 가공(normalize.region)이 출처의 시·도 값으로 정한다. 그 값이 비어 있으면 또 '전국'이 된다.
--   재수집·재발행 뒤에 이 파일을 한 번 더 돌리거나, 파이프라인에서 이름 앞 지역명으로 보정하는 규칙을 넣어야 한다.
--   (지금은 DB 값만 고친다 — 근거는 아래 주석에 남긴다.)
--
-- 실행: Supabase SQL Editor 에서 한 번 실행. 여러 번 돌려도 결과는 같다(이미 고친 행은 region 조건에 걸리지 않음).
-- ============================================================

BEGIN;

-- 전남 구직자 자격증 취득지원 — 대상: "신청일 기준 전라남도에 사는 분"
UPDATE programs SET region = '전남', district = NULL
 WHERE slug = '전남-구직자-자격증-취득지원-ba6b0a1d' AND region = '전국';

-- 충남 공주의료원 취약계층 의료지원 — 대상: "충청남도에 사는 65세 이상 …" (의료원 소재지는 공주시, 대상은 충남 전체)
UPDATE programs SET region = '충남', district = NULL
 WHERE slug = '충남-공주의료원-취약계층-의료지원-8c8295c8' AND region = '전국';

-- 경남동행론(직접대출) — 대상: "주민등록상 경상남도에 90일 이상 계속 살고 있는 분"
UPDATE programs SET region = '경남', district = NULL
 WHERE slug = '경남동행론직접대출-f91dbd79' AND region = '전국';

-- 동작구 공영·거주자주차장 이용요금 감면 — 서울특별시 동작구 사업
UPDATE programs SET region = '서울', district = '동작구'
 WHERE slug = '동작구-공영거주자주차장-이용요금-감면-c34ae27b' AND region = '전국';

-- 김포시 장사시설 사용료 감면 — 경기도 김포시 사업
UPDATE programs SET region = '경기', district = '김포시'
 WHERE slug = '김포시-장사시설-사용료-감면-0978cb51' AND region = '전국';

-- 연수구 문화시설 이용요금 감면 — 인천광역시 연수구 사업
UPDATE programs SET region = '인천', district = '연수구'
 WHERE slug = '연수구-문화시설-이용요금-감면-82e451aa' AND region = '전국';

-- 제주 표기 통일 — 같은 지역이 '제주도'·'제주' 로 섞여 있었다 (지역 페이지는 별칭으로 둘 다 찾지만 카드 표기가 달라 보임)
UPDATE programs SET region = '제주' WHERE region = '제주도';

COMMIT;
