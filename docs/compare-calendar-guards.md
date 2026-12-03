# 마감일 캘린더 저장 · 지역 비교 허브 · 옛 기준 금액 가드

2026-12-04 작업. 12-04 아침 수집에서 나온 문제(옛 기준 금액·원문이 얇아진 갱신)와 AI 에이전트 시대 유입 개선점(P1~P3)을
사이트 기능으로 옮긴 것이다. 모두 **정적 캐시(`revalidate = false`)를 그대로 둔 채** 붙였다 — 새 서버 라우트 없이
문자열 조립과 배포 때의 DB 읽기만 쓴다(docs/isr-cache.md).

## 1. 내 캘린더에 마감일 저장

- 화면: 상세 페이지 제목 카드의 공유 버튼 옆 + 오른쪽 '신청 기간' 카드(`components/AddToCalendar.tsx`, 클라이언트).
- 마감일(`application_end`, 없으면 마감 문구의 마지막 날짜)이 있고 **아직 마감 전**일 때만 그린다. 상시·마감 글에는 버튼이 없다.
- 두 가지 길:
  - **구글 캘린더**: `https://calendar.google.com/calendar/render?action=TEMPLATE&dates=YYYYMMDD/YYYYMMDD` (올데이 일정)
  - **`.ics` 파일**: 아이폰 캘린더·아웃룩·삼성 캘린더용. 종일 일정 + 알림 두 번(`-P3D`·`-P1D`).
    구글 캘린더 주소에는 알림 파라미터가 없어서, 알림까지 원하면 `.ics` 로 받아야 한다(화면에 그렇게 적었다).
- 일정 제목은 `[마감] 사업명`, 설명에 한 줄 요약·주관 기관·마감일·**공고 주소**가 들어간다.
- 만드는 코드는 `lib/calendar.ts` 의 순수 함수뿐이다(`calendarEvent`·`googleCalendarUrl`·`icsContent`·`foldIcsLine`).
  75옥텟 줄 접기는 한글(3옥텟)이 글자 중간에서 깨지지 않게 코드포인트로 센다. 검사: `web/tests/calendar.test.cjs`.
- 측정: `calendar_save` 이벤트(`method: google|ics`).

## 2. 제도 비교 허브 — 지역별 같은 제도

- `/compare` 아래에 **지역별 비교 허브**를 두었다: `/compare/regional/{slug}`
  - `veterans-memorial` 참전유공자 사망위로금 · `regional-scholarship` 지자체 장학금 · `regional-childbirth` 출산·첫돌 축하금
  - 표는 배포 때 `programs` 를 이름 낱말로 찾아 지역별로 묶는다(`lib/curated-programs.ts` 의 `listRegionalPrograms`).
    전국 사업은 표에서 뺀다. DB 를 못 읽으면(빌드 전) 표 대신 검색 링크만 두고 화면은 뜬다.
- 개별 글 하단에는 **자동 링크**가 붙는다(`components/CompareHubLink.tsx`) — 제목으로 허브를 판정하므로
  (`lib/compare-hubs.ts` 의 `regionalHubFor`) 수집이 늘어도 규칙 하나로 따라간다. 새 허브를 늘리려면 `REGIONAL_HUBS` 에 한 항목 추가.
- `/compare` 첫 화면에는 지역 허브 카드 3개와 **금액이 큰 비교 동선**(`HIGH_VALUE_GUIDES` — 전세대출·장려금·건강보험료·퇴직금·복지 자격)을 붙였다.
- 사이트맵(`/api/sitemap`)과 `llms.txt` 에도 허브 주소가 들어간다. 검사: `web/tests/compare-hubs.test.cjs`.

## 3. 옛 기준 금액 가드 (2026-12-04 세종시 청년 구직활동비)

원문에 `기준중위소득 150% (1인 3,342,668원)`처럼 **예전 고시 금액**이 적혀 있으면 화면의 2026년 환산표와 어긋난다.

- 2차 가공: `target`·`amount`·`summary` 에 있는 금액이 지금 고시와 다르면 반영이 **거절**된다(`core/median.py`, `check_refined_rules`).
  %만 남기면 통과한다. 표 값은 `web/lib/median-income.ts` 와 같아야 하고, `tests/test_median_consistency.py` 가 두 파일을 대조한다.
- 화면: 그래도 원문 금액이 화면 어딘가에 보이는 경우가 있어, 중위소득 표 위에 왜 다른지 한 줄로 적는다
  (`lib/median-threshold.ts` 의 `staleMedianAmounts` → `components/MedianIncomeBox.tsx`).
- 규칙 문서: `docs/refine-rules.md` 3항 6번. (DB `refine_rules` 는 다음 갱신 때 같은 문장으로 올린다.)

## 4. 본문 후퇴 가드 (원문이 얇아진 갱신)

2026-12-04 '사회적 배려대상자 도시가스요금 경감'의 원문 신청 방법이 `방문신청` 한 줄로 줄었다. 그대로 반영하면
정부24·복지로 온라인 안내가 사라진다.

- 발행 단계(`pipeline.guard_regressions`): 기존 값이 40자 이상인데 새 값이 그 **60% 미만**이면 기존 값을 남긴다
  (`summary`·`target`·`amount`·`apply_method`·`content_html`). 남긴 칸은 반영 보고 `regression_guarded` 에 보인다.
- 정말 짧아진 것이 맞으면 refined 에 `allow_shorter: true` 를 달아 보낸다(규칙 13항).
- 기존 본문을 비교하려고 `store.programs_existing` 이 지금 본문 칸까지 읽는다(응답은 '이미 있는 글'만 온다).
- 검사: `tests/test_shorter_source_guard.py`.

## 5. 대기열 구성 (export-pending)

- **원문 부실 건은 뽑기 전에 뺀다** (`normalize.is_thin_notice`): `target_raw`<40자·`benefit_raw`<15자·`apply_raw`<30자 중
  **둘 이상**이면 부실. 칸 자체가 없는 출처는 판정하지 않는다. 영구 스킵은 아니다(원문이 채워지면 다시 본다).
  건수는 `counts.thin_skipped` 로 보고된다.
- **수요 우선 배정**: 정부24 조회수 500 이상인 건에 대기열의 절반(`DEMAND_LANE_SHARE=0.5`)을 먼저 준다.
  블로그 검색량(`blog_posts`)은 네이버 키가 필요해 뽑을 때 볼 수 없다 — 대기열에 실은 뒤 `evidence` 로 확인하고
  2차 가공에서 거른다(규칙 8항). 건수는 `counts.demand_lane`.
- 검사: `tests/test_queue_demand.py`.

## 6. llms.txt (AI 에이전트 진입점)

- 맨 위에 **대표 경로** 네 줄 고정: `/calculator` · `/compare` · 서식(`/post/{slug}/download?i=`) · `/open`.
  `/download` 라는 전용 허브는 이 저장소에 없다(2026-12-04 확인 — 404). 서식은 공고별 경로로 안내한다.
- 분야별 '함께 보면 좋은 계산기' 4줄, 사업 줄 끝에 분야에 맞는 계산기 링크 1개.
- 지역별 비교 허브 3줄.
