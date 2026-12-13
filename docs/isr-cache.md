# 화면 캐시 — 왜 시간 갱신(ISR)을 끄고 배포 때 HTML 을 만드는가

2026-12-03 `https://gov.mmiinngg.com/` 의 `/` · `/latest` · `/category/*` · `/calculator/*` ·
`/post/*` 가 **간헐 HTTP 500 (Internal Server Error)** 과 **503 (error code: 1102)** 으로
8번 중 3~5번 끊겼다. 원인을 Cloudflare 대시보드(관측 로그·이슈)와 배포된 `worker.js` 로
확인했고, 아래처럼 고쳤다.

## 증상

| 경로 | 응답 | 비고 |
| --- | --- | --- |
| `/` · `/latest` · `/category/*` · `/calculator/*` · `/post/*` · `/community` | 200 과 500/503 이 섞임 (40~50%) | `export const revalidate` 가 있던 화면 |
| `/about` · `/privacy` · `/terms` · `/glossary` · `/contact` | 항상 200 | `revalidate` 가 없던 정적 화면 |
| `/api/programs` | 항상 200 | 캐시를 쓰지 않는 라우트 |
| `/api/stats` · `/api/sitemap` · `/rss.xml` | 500 섞임 | `revalidate` 가 있던 라우트 |

500 응답은 `content-type: text/plain`, 본문 `Internal Server Error` (21바이트) 였고
`server-timing: cfWorker;dur=6` / 호출 메타데이터 `CPU 시간 5ms` 로 **CPU 문제가 아니라
렌더 도중 던져진 예외**였다. 503 은 `1102` = 무료 플랜 CPU 10ms 초과로, 둘은 별개 증상이다.

## 원인 — 요청이 끝난 뒤에 끝나야 하는 재생성

Cloudflare 관측 로그(이슈 탭)에 남은 실제 오류:

```
Error: This promise was created by a request that has since ended, so it can never settle.
With the handle_cross_request_promise_resolution compatibility flag, a promise can only settle
in the request that created it, and settling it after that request ends is dropped.
    at async rF.get (worker.js:33649:206)              ← Next 16 ResponseCache.get
    at async o6.handleResponse (worker.js:38142:57)    ← NextNodeServer.handleResponse
    at async NextNodeServer.renderToResponseWithComponentsImpl
    ...
```

`handle_cross_request_promise_resolution` 은 `compatibility_date` 2024-10-14 부터 기본으로 켜지는
플래그다(우리는 `compatibility_date: 2026-11-01`). 즉 이 오류는 새 동작을 위반했다는 뜻이고,
**켜거나 끌 설정 문제가 아니라 Next 16 과 Workers 요청 수명이 맞지 않는 문제**다.

일어난 순서:

1. ISR 화면의 캐시가 `revalidate`(5분·30분) 만큼 지나 STALE 이 된다.
2. `ResponseCache.get()` 이 **먼저 낡은 HTML 로 응답을 끝낸다**(`resolve(previousEntry)`).
3. 같은 함수가 이어서 진행 중인 재생성(페이지 다시 그리기 → R2 쓰기)은 그 요청 컨텍스트에 매달려 있다.
4. 응답이 끝나 요청 컨텍스트가 사라지면, 그 안의 후속 작업(continue)은 **버려진다**.
   Cloudflare 문서: "promise continuations ... dropped with a warning if the correct context has already ended".
5. 재생성 프로미스는 끝나지 않은 채 `ResponseCache.getBatcher.pending` 에 남는다(이 맵은
   라우트 모듈마다 하나 = **isolate 하나를 여러 요청이 공유**).
6. 다음 요청이 같은 화면을 부르면 그 죽은 프로미스를 기다린다 → 위 오류 → 500 (6ms, 즉시 실패).
7. isolate 가 살아 있는 동안 그 화면은 계속 500 → 8번 중 3~5번 실패처럼 보인다.

무료 플랜 CPU 10ms 안에서 12~50장 카드를 다시 그리는 재생성이 끝나지 못하는 것이 4번을
거의 확정으로 만들고, 그래서 `/` 같은 무거운 화면이 가장 자주 걸렸다. `/about` 도 캐시는 30분마다
낡았지만 재생성이 가벼워 요청 안에서 끝났고, 그래서 40회 넘게 요청해도 한 번도 실패하지 않았다.

## 고친 방법 — 캐시가 STALE 이 되는 순간 자체를 없앤다

두 겹으로 막았다.

**1) 화면·라우트의 시간 갱신 끄기** — `export const revalidate = 300 | 1800 | 3600` → **`false`**.
바뀐 화면: `/` · `/latest` · `/category/[slug]` · `/region/[sido]/[sigungu]` · `/guide(/[slug])` ·
`/compare(/[slug])` · `/calculator/*`(9종 + layout) · `/post/[slug]` · `/community(/[id])` ·
`/api/stats` · `/api/sitemap` · `/rss.xml` · `/llms.txt`.

**2) 데이터 fetch TTL 도 배포 주기보다 길게** — `PUBLIC_REVALIDATE` 1800 → 365일
(`lib/supabase.ts`). OpenNext 는 **페이지 캐시 TTL 을 그 페이지가 부른 fetch TTL 중 가장 짧은 값**으로
잡는다(PR #74 에서 실측). 그래서 화면 revalidate 만 false 로 두면 fetch 1800초가 상한이 되어
30분마다 STALE 이 되고 1~6번 경로가 그대로 남는다 — 실제로 배포된 미리보기에서 `/latest` 가
`s-maxage=1800` 으로 나왔다. fetch TTL 까지 늘려야 캐시가 배포 전에 낡지 않는다.

후기·게시판은 예외다. 공개 읽기는 5분(`REVIEW_REVALIDATE`)이지만, **게시판 화면이 그 값을 쓰면 페이지
TTL 이 5분으로 깎이므로** 화면 렌더에는 `viewer.revalidate = PUBLIC_REVALIDATE` 를 넘긴다.
새 글은 화면이 브라우저에서 `/api/community`(5분)로 받아 덮으므로 첫 그림이 배포 시점이어도 된다.

**3) 카드의 후기 수만 브라우저가 다시 받는다** — 화면이 배포 때 만들어지면 목록 카드의 `후기 N` 도
그때 값에 머문다(`withReviewCounts` 도 `{ revalidate: PUBLIC_REVALIDATE }` 로 센다). 숫자만은 새 글이
올라오면 바로 보여야 하므로 `/api/community/counts?ids=…`(최대 100개, `no-store`, DB 캐시 없이 집계)를
두고 `components/ReviewBadge.tsx` 가 마운트 때 한 번(카드 여러 장 → 요청 1번) 받아 배지를 덮어쓴다.
조회가 실패하면 서버가 그린 값을 그대로 둔다.

내용 갱신은 이렇게 이뤄진다.

- **공고·해설·사이트맵**: 매일 05:30 수집 → 06:10 피클 가공 → 반영 워크플로(`apply-refined.yml`)의 마지막 단계가
  `cloudflare-deploy.yml` 을 불러 새로 만든다(2026-12-13 — 반영분이 1건 이상일 때만 부른다).
  (배포가 곧 갱신이므로 5분·30분 지연을 잃는 것이 아니라, 배포 주기만큼만 늦어진다.)
- **목록·후기·통계**: 화면이 브라우저에서 `/api/programs` · `/api/stats` · 게시판 API 로 받아 덮는다
  (`HomeClient` · `CommunityBoard` · `BookmarkProvider`). 카드의 후기 수는 `ReviewBadge` 가
  `/api/community/counts` 로 숫자만 다시 받으므로 새 후기가 바로 보인다.
- **계산기 법정 수치(calc_rule)·공고 데이터**: DB 수정은 **다음 배포부터** 반영된다.
  Data Cache 도 배포 전까지 유지되므로, SQL 로 급히 고친 값은 재배포해야 화면·`/api/programs` 에 보인다.

## 배포 직후에 남는 것 — 옛 캐시 항목

OpenNext 의 R2 ISR 캐시 키에는 buildId 가 들어가지만, 이 저장소에서는 배포를 넘겨 옛 항목이 그대로
남는 것을 확인했다(옛 300초 항목이 배포 뒤에도 HIT/STALE 로 계속 나옴). `wrangler.jsonc` 의
`NEXT_INC_CACHE_R2_PREFIX` 를 올려 두었지만, 미리보기 실측에서는 아직 옛 항목(`/llms.txt` 가 옛 값
`s-maxage=3600`)이 보여 **값이 실제로 적용되는지는 확인되지 않았다**. 그래서 머지·배포 직후:

- 대부분 경로는 배포 때 다시 채워져 `s-maxage=31536000`(시간 갱신 없음)으로 바뀐다.
- 옛 300초 항목이 남은 경로는 한 번 더 STALE 이 될 수 있다. 그때 500 이 보이면 R2 버킷
  `gov-project-inc-cache` 의 옛 앞머리(`incremental-cache/`)를 비우면 다음 요청부터 새로 그린다.

## 게시판 글 상세(/community/[id]) — 구운 글과 배포 뒤 새 글

2026-12-04. 이 화면은 `revalidate = false` 지만 `generateStaticParams` 가 없어서, **배포 뒤 처음 열리는
주소는 늘 그 자리에서 서버 렌더**를 했다. 공고 상세와 달리 글이 하루에도 몇 건씩 새로 올라오므로, 새 글의
첫 방문이 Workers 무료 CPU 10ms 를 넘기면 503(1102) 이 날 수 있었다.

- **구운 글** — `scripts/community-ids.mjs` 가 `npm run build` 앞(prebuild)에서 공개 글 id 목록을
  `web/lib/community-static-ids.json` 에 적고, `generateStaticParams` 가 그 목록으로 HTML 을 미리 그린다.
  이 글은 정적 HTML 그대로 나가서 서버가 아무것도 그리지 않는다.
- **배포 뒤 새 글(목록에 없는 id)** — 서버는 DB 를 읽지 않고 `components/CommunityPostShell` 만 보낸다.
  껍데기는 브라우저에서 `/api/community/posts/[id]` 를 불러 글·댓글을 그린다. 404(없는 글)·403(건의·제보)도
  API 응답에 맞춰 안내한다. `dynamicParams` 는 기본값(true)이라 새 글이 404 가 되지 않는다.
- 껍데기 화면은 검색에 남길 내용이 없으므로 `noindex` 다. 다음 배포에서 그 글도 목록에 들어가 구워지면
  그때부터 진짜 제목·본문·JSON-LD 가 HTML 에 들어간다.
- 목록은 **한 파일**을 구울 때와 화면이 같이 본다 — 두 곳이 어긋나면 조용히 한쪽만 동작한다
  (`tests/community-static-ids.test.cjs` 가 규칙을 고정한다).
- 환경값이 없거나 DB 가 잠깐 막히면 스크립트는 지난 목록을 그대로 두고 빌드는 계속된다. 목록이 비면
  미리 굽는 글은 없고 모든 글이 껍데기로 열린다(기능은 그대로, 첫 그림만 브라우저가 채운다).
- 되돌리려면 `prebuild` 를 빼고 `generateStaticParams`·껍데기 분기를 지우면 예전처럼 첫 요청이 그린다.

## 남은 것 / 되돌리는 법

- ~~`/region/[sido]`(=`?cat=`) 와 `/post/[slug]/download`(=`?i=`) 는 `searchParams` 를 서버에서 읽어
  여전히 요청마다 SSR 이다~~ → **2026-12-03 정적으로 바꿨다**(아래).
- 2026-12-03: `?cat=` · `?i=` 를 브라우저가 읽게 바꿔 두 화면을 정적(`revalidate = false`)으로 만들었다.
  - `/region/[sido]`: 서버는 분야와 무관한 그 지역 전체(최대 50건)를 그리고, 분야 탭의 `?cat=` 은
    `components/RegionProgramList.tsx` 가 읽어 거른다. 배포 때 모든 시도 허브를 그려 둔다
    (`generateStaticParams` = `SIDO_LIST`) — 첫 방문 요청에서 렌더하지 않는다.
  - `/post/[slug]/download`: 글(slug)로 정해지는 내용은 서버가, 서식 번호(`?i=`)로 정해지는 조각
    (형식 배지·제목·다운로드 카드·서식 정보 두 줄·다른 서식 목록)은 `components/FormDownloadParts.tsx`
    가 브라우저에서 고른다. 범위 밖 `?i=` 는 404 대신 첫 서식을 연다(화면은 noindex, 들어오는 링크는 모두
    상세 페이지가 만드는 올바른 번호).
  - 주소를 읽는 방식은 홈과 같다 — `next/navigation` 의 `useSearchParams` 가 아니라 `app/useUrlParams.ts`
    (정적 HTML 에서 목록을 떼어 내지 않으려고 브라우저에서 주소를 직접 읽는다).
- 화면별 5분 갱신을 되살리려면 둘 중 하나가 먼저다.
  1. Workers 유료 플랜(월 $5, CPU 30초)으로 올려 재생성이 끝까지 돌게 한다.
  2. `@opennextjs/cloudflare` 가 재생성을 요청 컨텍스트 밖(`ctx.waitUntil`/DO 큐)에서 끝내도록 고쳐진 뒤
     `revalidate` 를 되돌린다. 2026-12-03 현재 1.20.18 → 1.20.19 에는 이 수정이 없다
     (관련: opennextjs-cloudflare#1464 "cross-request dedupe hangs requests").
- 되돌릴 때는 화면 파일의 `export const revalidate = false;` 를 원래 초(300/1800/3600)로 바꾸면 된다.
  위 1·2 중 하나가 준비되지 않은 상태에서 되돌리면 500 이 다시 시작된다.
  `PUBLIC_REVALIDATE` 를 짧게 되돌릴 때도 마찬가지다 — 화면 revalidate 를 먼저 숫자로 되돌린 뒤에 줄인다.
