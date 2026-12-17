# 지역×상황 총정리 (`/summary`) — 검색이 들어오는 묶음 페이지

2026-12-17 추가. 대상: `web/lib/summary-hubs.ts`, `web/app/summary/**`, `web/lib/db.ts`
(`countProgramsByRegionCategory`·`listSummaryPrograms`), `web/app/api/sitemap/route.ts`,
`web/app/llms.txt/route.ts`, `web/lib/ad-policy.ts`, `web/edge-cache.mjs`

## 왜

공개 글이 718건까지 늘었는데도 검색 유입은 7일 25건 수준이었다. 사람들은 검색창에 개별 지자체
공고명(`OO시 OO수당 신청`)보다 **지역 + 상황**의 묶음(`서울 출산 지원금`, `경기 청년 월세`)을 친다.
이미 DB 에 있는 공고를 지역×상황으로 다시 묶어, 롱테일 검색이 들어올 자리를 만든다.

## 화면

| 주소 | 무엇 |
| --- | --- |
| `/summary` | 목차 — 상황 6종 × 색인되는 시도 (건수와 함께) |
| `/summary/{시도}-{상황}` | 예: `/summary/서울-출산` — 지자체 사업 + 전국 제도 + 시군구 분포 + 확인사항 + FAQ |

- 상황 6종은 DB `programs.category` 와 1:1 이다: 출산 · 육아 · 청년 · 주거 · 창업 · 기타복지(생활).
- 페이지 구성: 건수·마감 임박·시군구 분포(실제 데이터) → 지자체 사업 카드(마감 임박 순) →
  전국 제도 카드 → 신청 전 확인할 것 → 같은 지역 다른 상황 / 같은 상황 다른 지역 →
  계산기·제도 비교·상황 가이드 → FAQ. 구조화 데이터는 `CollectionPage`(+`ItemList`) ·
  `BreadcrumbList` · `FAQPage`.
- 내부 링크: `/region/{시도}` 에 "상황별 지원금 총정리" 칸, `/guide/{slug}` 아래에 "우리 지역에서는
  얼마나 받을까요"(`lib/summary-hubs.ts` 의 `GUIDE_SITUATION`), 개별 글은 카드로 연결된다.

## 색인·광고 기준 (한 곳에서 판정)

```ts
// lib/summary-hubs.ts
summaryIndexable(local, national) = local >= 3 && local + national >= 8
```

- 지역 사업이 3건 미만인 조합은 **화면은 뜨지만 noindex + 광고 없음**(`<NoAds />`).
  지역 이름만 바꾼 거의 같은 화면이 수십 개 생기는 것을 막는다 — 얇은 페이지는 검색·애드센스 모두 손해다.
- 같은 함수를 화면(`generateMetadata`·`generateStaticParams`), 사이트맵, 목차, `llms.txt` 가 함께 쓴다.
  한 곳만 빠뜨리면 "색인하지 않는 페이지를 사이트맵에 넣는" 어긋남이 생긴다.

## 데이터·캐시

- `countProgramsByRegionCategory()` — 공개·신청 가능 글의 `region` × `category` 격자를 **한 번의 조회**로
  세고(마감·합친 중복 제외, `region` 은 `normalizeSido` 로 정규화, 전국은 `"전국"` 키) 10분 기억한다.
  배포 때 100여 쪽이 같은 숫자를 쓰므로 조합마다 묻지 않는다.
- `listSummaryPrograms(sido, category)` — 그 시도(시군구 전용 포함) + `region='전국'` 을 나눠 읽는다.
  카드 칸만(`HUB_COLUMNS`), 마감 임박 순, 지역 30건·전국 12건까지.
- 화면은 `revalidate = false` — 배포 때 만든 HTML 을 그대로 쓰고, 새 글은 매일 재배포에서 들어온다
  (docs/isr-cache.md). 엣지 캐시 대상에도 `/summary` 를 넣었다(docs/edge-cache.md).

## 상황을 하나 더할 때

1. `lib/summary-hubs.ts` 의 `SITUATIONS` 에 항목 추가 — `key`(URL)·`category`(DB 값)·문구·FAQ·
   계산기/비교/가이드 링크. DB 에 없는 분야를 넣으면 건수가 0이라 열리지 않는다.
2. 문구는 **지역 중립 + 사실만**. 금액·기한 판단은 계산기·비교로 넘기고, 지역마다 갈리는 부분은
   "지역 조례·공고에서 확인" 으로 남긴다(KB).
3. 테스트: `web/tests/summary-hubs.test.cjs` (분야 1:1·주소 왕복·색인 기준이 화면·사이트맵에 함께 걸리는지).
