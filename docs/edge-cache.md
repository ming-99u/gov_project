# 엣지 캐시 (홈·상세 HTML 을 CDN 에서 바로 내보내기)

2026-12-04 추가. 대상: `web/edge-cache.mjs`, `web/wrangler.jsonc`

## 왜

- 네 사이트는 배포 때 HTML 을 다 만들어 둔다(`revalidate = false`). 그런데 그 HTML 은 OpenNext Worker 가
  R2 캐시에서 꺼내 오고, Cloudflare 는 **Worker 응답을 기본으로 CDN 에 캐시하지 않는다**
  (`cf-cache-status` 헤더가 비어 있었다).
- 그래서 방문자마다 Worker 실행 + R2 왕복이 붙었고, 홈 첫 응답이 1초를 넘는 경우가 있었다(TTFB 1.1~1.9초).
- 자료는 하루 한 번(06:10 수집 → 재배포)만 바뀐다. 공개 화면 HTML 은 1시간 동안 엣지에 그대로 둬도 된다.

## 어떻게

`wrangler.jsonc`

```jsonc
"main": "edge-cache.mjs",
"version_metadata": { "binding": "CF_VERSION_METADATA" }
```

`edge-cache.mjs` 는 `.open-next/worker.js` 를 감싸 `caches.default` 로 HTML 을 담는다.
2026-12-18 부터 판단 규칙은 `edge-cache-rules.mjs` 에 따로 있다(테스트가 직접 부른다 — `tests/cpu-1218.test.cjs`).

- 담는 것: `GET` · 문서 요청(`Accept: text/html`) · 공개 경로 · 쿼리스트링 없음 · 200 · `Set-Cookie` 없음
- 담지 않는 것: `/admin` `/api` `/auth` `/me` `/mypage` `/community` (개인·회원 데이터), 오류 응답,
  `Cache-Control: no-cache|no-store` 가 붙은 요청(새로 고침·`router.refresh`), `Origin` 요청(CORS)
- 캐시 키: `https://edge-cache.internal/{배포 버전}{경로}` — 배포가 바뀌면 새 키라 **묵은 화면이 나오지 않는다**
- TTL: 엣지 1시간(`s-maxage=3600`), 브라우저 5분(`max-age=300`)

응답 헤더 `X-Edge-Cache: HIT|MISS` 로 확인할 수 있다.

## 확인

```bash
curl -sI https://gov.mmiinngg.com/ | grep -i "x-edge-cache\|cache-control"
curl -s -o /dev/null -w "%{time_starttransfer}\n" https://gov.mmiinngg.com/   # 두 번째부터 0.1초 안팎
```

## 되돌리기

`wrangler.jsonc` 의 `main` 을 `.open-next/worker.js` 로 되돌리면 원래(Worker 가 R2 에서 읽는) 동작이다.
`edge-cache.mjs` 는 남겨 두어도 쓰이지 않는다.

## 공개 데이터까지 넓힘 (2026-12-17)

공고 데이터는 하루 한 번만 바뀌는데, 크롤러·AI 에이전트가 `/sitemap.xml` · `/llms.txt` ·
`/api/programs` · `/api/post/{slug}` 를 거듭 부를 때마다 Worker 가 Supabase 를 다시 읽었다.
Worker 가 스스로 만든 응답은 `Cache-Control` 만 붙여서는 CDN 에 남지 않으므로, 아래 것도 같은
Cache API 에 직접 담는다(조건 문자열 포함, 같은 주소 = 같은 답).

| 경로 | 엣지 TTL | 브라우저 |
| --- | --- | --- |
| `/sitemap.xml` · `/llms.txt` · `/llms-full.txt` · `/robots.txt` | 1시간 | 1분 |
| `/rss.xml` · `/api/stats` · `/api/post/related` | 30분 | 1분 |
| `/api/programs` | 10분 | 1분 |
| `/api/post/{slug}` | 1시간 | 1분 |
| `/api/community/counts` | 2분 | 1분 |

담지 않는 것 — `Origin` 헤더가 붙은 요청(다른 사이트에서 부른 CORS 요청, 출처별로 답이 다르다),
`Set-Cookie` 가 붙은 응답, 200 이 아닌 응답, 목록에 없는 `/api/*`(쓰기·회원 API).

## 프리페치(RSC) 응답까지 (2026-12-18)

Cloudflare 메트릭 24시간: 호출 8.7k · **503 188건** · 실패 원인 `Worker exceeded CPU time limit` 218건 ·
CPU P50 11.7ms(무료 한도 10ms). 실패 요청의 절반 이상이 `/open?_rsc=…` 같은 **Next 프리페치**였다 —
그 요청만 엣지 캐시를 일부러 건너뛰어(모양이 달라서), 방문자 한 명이 사이트를 둘러볼 때마다 수십 번 Worker 가
페이지를 다시 그렀다.

- 이제 **공개 화면의 RSC 응답도 HTML 과 같은 TTL(1시간)** 로 담는다. 개인화 경로(`/admin`·`/auth`·`/me`·`/mypage`·`/community`·`/api`)는 그대로 제외
- 캐시 키: `…/{배포 버전}{경로}{쿼리(?_rsc 제외)}#{프리페치여부}:{State-Tree 해시}` — 같은 주소라도
  출발 화면이 다르면 Next 가 다른 조각을 주므로, 응답을 가르는 헤더는 전부 키에 들어간다
- `?_rsc=`(캐시를 비끼려고 클라이언트가 붙이는 값)는 키에서 뺑다 — 넣으면 적중률이 0 에 가깝다

## 필터 주소 (`/open?cat=주거`)

`/open` 은 쿼리를 읽지 않아 `?cat=주거` 도 전체 목록을 준다(공유·크롤러·에이전트에 오해 소지).
Worker 가 301 로 분야 페이지(서버가 실제로 거르는 화면)로 보낸다. 분야 페이지가 없는 값은 홈의 분야 필터(`/?cat=…&all=1`)로.
그 밖의 필터 주소(`/open?q=…`·`/latest?utm_…`)에는 `X-Robots-Tag: noindex, follow` 를 붙인다(색인만 제한, 링크는 따라감).

`/summary`(지역×상황 총정리, 2026-12-17)도 공개 화면 목록에 들어간다.
