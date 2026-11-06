# 수익 측정 — 페이지 유형별 RPM·세션당 PV

`gov_mmiinngg_adsense_outlook.xlsx` 의 수익시뮬레이션은 **가정치**(RPM 2,025원→3,120원, 세션당 PV 1.6→2.6)다.
아래처럼 실측을 모아 시트의 RPM·트래픽 비중·세션당 PV 칸을 바꾼다. 월 1회.

페이지 유형 구분은 코드 `web/lib/page-type.ts` 하나로 정해져 있고, GA4 와 애드센스가 같은 구분을 쓴다.

| 유형 (page_type) | 경로 | 시뮬레이션 시트 행 |
|---|---|---|
| `home` | `/` | 홈·목록 |
| `latest` | `/latest` | 홈·목록 |
| `glossary` | `/glossary` | 홈·목록 (용어 사전) |
| `category` | `/category/*` | 카테고리·지역 허브 |
| `region` | `/region/{시도}` | 카테고리·지역 허브 |
| `sigungu` | `/region/{시도}/{시군구}` | 카테고리·지역 허브 |
| `detail` | `/post/*` | 지원사업 상세 |
| `calculator` | `/calculator/*` | 계산기 |
| `trust` / `account` | 소개·약관 / 로그인·내 조건·찜 | 광고 없음 |

---

## 1. 애드센스 — URL 채널 (페이지 유형별 RPM)

애드센스 → 광고 → **URL 채널** → 새 URL 채널 (메뉴 위치는 바뀔 수 있다. 도움말에서 "URL 채널" 검색). 아래 4개를 만든다.

| 채널 이름 | URL |
|---|---|
| 상세 | `gov.mmiinngg.com/post/` |
| 계산기 | `gov.mmiinngg.com/calculator/` |
| 분야 허브 | `gov.mmiinngg.com/category/` |
| 지역 허브 | `gov.mmiinngg.com/region/` |
| 새 소식 | `gov.mmiinngg.com/latest` |
| 용어 사전 | `gov.mmiinngg.com/glossary` |

- 홈은 위 채널에 안 걸리는 나머지(전체 − 6채널)다.
- **광고 단위를 지면별로 나누면** 단위 보고서로도 지면을 가를 수 있다. 코드의 슬롯 이름(`web/components/AdSlot.tsx`)마다 단위를 만들고 ID 만 바꾼다:
  `post-mid`(상세 본문)·`post-guide`(상세 해설 아래)·`post-related`(관련 사업 사이)·`calc-mid`·`calc-guide`·`list-feed`·`glossary-mid`·`footer-banner`·`sidebar-sticky`.
  2026-11-06 에 7개 단위를 만들어 코드에 넣었다 (post-mid 2313187506 · post-guide 1000105833 · post-related 9458226537 ·
  calc-mid 8280876238 · calc-guide 6342922699 · list-feed 8440658335 · glossary-mid 5518981529). 푸터 5696015195, 레일 2921678048.
  옛 gov-post-mid(8093012621)·gov-grid(5304999507)는 더 쓰지 않는다.
- **애드센스 ↔ GA4 연결**(애드센스 → 계정 → 액세스 및 승인 → Google 애널리틱스 통합): 페이지 경로별 노출·클릭·수익이 GA4 에 들어와 `page_type` 과 함께 볼 수 있다. 광고 클릭은 코드에서 잡을 수 없어 이 연결이 유일한 방법이다.
- 보고서에서 측정기준을 **URL 채널**로 바꿔 채널별 **페이지 RPM** 을 본다. 최소 2주 이상 데이터가 쌓인 뒤 시트에 넣는다.
- 같은 화면에서 **자동 광고는 끈다** (광고 → 사이트 → 자동 광고: 인텐트 기반 형식·전면·앵커 끄기). 광고 위치는 `web/lib/ad-policy.ts` 가 정한다.

## 2. GA4 — 세션당 페이지뷰·유형별 트래픽 비중

1. GA4 속성·웹 데이터 스트림을 만들고 측정 ID(`G-…`)를 Vercel 환경변수 `NEXT_PUBLIC_GA_ID` 에 넣고 재배포한다.
   - 값이 있을 때만 태그가 켜지고, 개인정보처리방침에 애널리틱스 문구가 자동으로 나타난다.
   - 웹 데이터 스트림의 **향상된 측정 → "브라우저 기록 이벤트 기반 페이지 변경" 은 끈다** (코드가 page_view 를 직접 보내므로 중복 방지).
2. GA4 관리 → **맞춤 정의 → 맞춤 측정기준 만들기**: 이름 `페이지 유형`, 범위 `이벤트`, 이벤트 매개변수 `page_type`.
3. 보고서
   - **세션당 페이지뷰**: 보고서 → 참여도 → 개요의 "세션당 조회수".
   - **유형별 트래픽 비중**: 탐색 → 자유 형식, 측정기준 `페이지 유형`, 측정항목 `조회수`.

### GA4 이벤트 (코드가 보내는 것 — `web/lib/track.ts`)

| 이벤트 | 매개변수 | 뜻 |
|---|---|---|
| `page_view` | `page_type` | 화면 이동마다 (향상된 측정의 기록 변경 page_view 는 끈다) |
| `calc_submit` | `calc` | 계산기에서 결과를 본 횟수 — 시트의 계산기 KPI |
| `official_click` | `slug` | 상세에서 공식 신청 링크 클릭 (세션이 끝나는 지점) |
| `bookmark` | `action` add/remove | 찜 |
| `alert_cta_click` | `topic` | 알림 가입 안내 클릭 |
| `ad_status` | `slot`, `status` filled/unfilled | 지면별 광고 채움률 — unfilled 가 높은 지면은 단위 형식·크기 점검 |

모든 이벤트에 `page_type` 이 붙는다. GA4 관리 → 맞춤 정의에서 `page_type`·`calc`·`slot`·`status` 를 이벤트 범위 측정기준으로 등록한다.

## 3. 시트 갱신 (월 1회)

| 시트 칸 | 넣을 값 |
|---|---|
| 페이지 유형별 "현재 구조 RPM" | 애드센스 URL 채널별 페이지 RPM |
| 트래픽 비중 | GA4 `페이지 유형`별 조회수 ÷ 전체 |
| 세션당 페이지뷰 | GA4 세션당 조회수 |

바꾸고 나면 "개선 후" 가정은 실측 대비 몇 % 오를지로 다시 잡는다 (예: 상세 해설을 채운 사업만 따로 RPM 비교).

## 4. 검색 등록 (한 번)

- **Google Search Console**: 도메인 속성 추가 → `https://gov.mmiinngg.com/sitemap.xml` 제출 → 색인 생성 보고서의 "제외됨" 사유 확인.
  얇은 목록(5건 미만 분야·지역·시군구)은 의도적으로 `noindex` 라 제외로 보이는 게 정상이다.
- **네이버 서치어드바이저**: 사이트 등록 → 사이트맵 제출 → robots.txt 수집 요청.

## 5. 지금 측정할 수 없는 것

- 우리 사이트 조회수는 GA4 가 쌓인 뒤 쓸 수 있다. 그 전까지는 출처 포털 조회수(`programs.views`, 정부24)로
  `guide_next`·`staging_pick` 우선순위를 정한다. 정부24 외 출처는 조회수가 없어 최근 순.
