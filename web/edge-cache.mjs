/**
 * Cloudflare Edge 캐시 — 화면 HTML 과 공개 데이터(JSON·XML·텍스트)를 CDN 앞단에서 바로 내보낸다.
 *
 * 왜 필요한가 (2026-12-04)
 *  네 사이트는 배포 때 HTML 을 다 만들어 두지만(revalidate=false), 그 HTML 은 OpenNext Worker 가
 *  R2 캐시에서 꺼내 온다. 그래서 요청마다 Worker → R2 왕복이 붙고, Cloudflare 는 Worker 응답을
 *  기본으로 CDN 에 캐시하지 않는다(cf-cache-status 가 비어 있었다). 홈 첫 응답이 1초를 넘던 이유다.
 *
 * 2026-12-17: 공개 API·사이트맵·llms.txt 까지 캐시 대상으로 넓혔다.
 *  Worker 가 스스로 만든 응답은 Cache-Control 만 붙여서는 CDN 에 남지 않는다 — 이 Worker 가 Cache API
 *  에 직접 담아야 한다. 그동안 크롤러·AI 에이전트가 /sitemap.xml·/llms.txt·/api/programs 를 부를 때마다
 *  Worker 가 Supabase 를 다시 읽어(공고 목록 수백 행) 전송량과 CPU 를 썼다.
 *  공고 데이터는 하루 한 번(수집 뒤 재배포)만 바뀌므로 몇 분~한 시간 그대로 두어도 된다.
 *
 * 캐시 키에 배포 버전(CF_VERSION_METADATA.id)을 넣어 두므로, 새 배포가 나가면 새 키로 다시 채우고
 * 옛 항목은 TTL 이 지나며 저절로 빠진다(배포 직후에도 묵은 화면이 남지 않는다).
 *
 * 캐시하지 않는 것 — 절대
 *  · /admin · /auth · /me · /mypage · /community (개인·회원 데이터, 세션 의존)
 *  · 목록 밖의 /api (쓰기·회원 API)
 *  · Origin 헤더가 붙은 요청(다른 사이트에서 부른 CORS 요청) — 출처별로 답이 달라 캐시 키 하나로는 위험하다
 *  · Set-Cookie 가 붙은 응답, 200 이 아닌 응답
 *
 * 이 파일은 wrangler.jsonc 의 main 이다. .open-next/worker.js(OpenNext 산출물)를 감싼다.
 */
import worker from "./.open-next/worker.js";

// wrangler.jsonc 의 Durable Object 바인딩(NEXT_CACHE_DO_QUEUE — ISR 재생성 큐)은
// 엔트리포인트에서 그 클래스들을 내보내야 배포된다. OpenNext 산출물의 것을 그대로 다시 내보낸다.
export { DOQueueHandler } from "./.open-next/worker.js";

/** 공개 화면 — 여기 있는 경로만 엣지 캐시 대상. 조건별 화면(?q=·?cat=)은 캐시하지 않는다 */
const PUBLIC_PATH = [
  /^\/$/,
  /^\/latest\/?$/,
  /^\/open\/?$/,
  /^\/next-year\/?$/,
  /^\/glossary\/?$/,
  /^\/guide(\/|$)/,
  /^\/compare(\/|$)/,
  /^\/calculator(\/|$)/,
  /^\/category\//,
  /^\/region\//,
  /^\/summary(\/|$)/,
  /^\/post\//,
  /^\/about\/?$/,
  /^\/terms\/?$/,
  /^\/privacy\/?$/,
  /^\/contact\/?$/,
];

/** 화면 HTML 엣지 캐시 유지 시간(초). 자료가 하루 한 번 바뀌므로 1시간이면 충분하다 */
const HTML_TTL = 3600;

/**
 * 공개 데이터 — 주소(정규식)와 캐시 시간(초).
 *
 * 조건 문자열(?pageSize=·?slug=·?ids=)까지 캐시 키에 넣는다(같은 주소 = 같은 답). 회원 데이터가 섞이지
 * 않는 읽기 전용 GET 만 넣는다. Origin 헤더가 붙은 요청은 아래 cacheableRequest 가 걸러 낸다.
 *  - /sitemap.xml · /llms.txt · /llms-full.txt — 배포 때 만든 고정 파일(크롤러·AI 가 자주 부른다)
 *  - /api/programs — 목록 JSON(에이전트가 llms.txt 를 보고 부른다). 10분이면 충분하다
 *  - /api/post/related — 상세 하단 추천(30분)
 *  - /api/post/{slug} — 글 한 건 JSON(1시간)
 *  - /api/community/counts — 카드 후기 수 배지(2분) — 화면이 새 후기를 곧바로 반영해야 해서 짧게
 */
const DATA_RULES = [
  { path: /^\/sitemap\.xml$/, ttl: 3600 },
  { path: /^\/llms\.txt$/, ttl: 3600 },
  { path: /^\/llms-full\.txt$/, ttl: 3600 },
  { path: /^\/rss\.xml$/, ttl: 1800 },
  { path: /^\/robots\.txt$/, ttl: 3600 },
  { path: /^\/api\/sitemap\/?$/, ttl: 3600 },
  { path: /^\/api\/programs\/?$/, ttl: 600 },
  { path: /^\/api\/stats\/?$/, ttl: 1800 },
  { path: /^\/api\/post\/related\/?$/, ttl: 1800 },
  { path: /^\/api\/post\/[^/]+\/?$/, ttl: 3600 },
  { path: /^\/api\/community\/counts\/?$/, ttl: 120 },
];

function isPublicPath(pathname) {
  return PUBLIC_PATH.some((re) => re.test(pathname));
}

function dataRule(pathname) {
  return DATA_RULES.find((rule) => rule.path.test(pathname)) ?? null;
}

/** 캐시해도 되는 응답 모양인가 (HTML·JSON·XML·평문) */
function cacheableType(type) {
  return (
    type.includes("text/html") ||
    type.includes("application/json") ||
    type.includes("application/xml") ||
    type.includes("application/rss+xml") ||
    type.includes("text/plain")
  );
}

/**
 * 이 요청의 응답을 엣지에 둘 수 있는가 — 둘 수 있으면 { ttl } 을 돌려준다.
 * Origin 이 붙은 요청(CORS)은 출처별로 답이 달라 캐시하지 않는다 — 개인 정보가 섞일 여지를 만들지 않는다.
 */
function cacheRule(request, url) {
  if (request.method !== "GET") return null;
  if (request.headers.get("Origin")) return null;
  // RSC·prefetch 는 Next 클라이언트 이동용 응답이라 모양이 다르다 — 그대로 Worker 로 보낸다
  if (
    request.headers.get("RSC") ||
    request.headers.get("Next-Router-Prefetch") ||
    request.headers.get("Next-Router-State-Tree")
  ) {
    return null;
  }
  const accept = request.headers.get("Accept") || "";

  const data = dataRule(url.pathname);
  if (data) return { ttl: data.ttl, kind: "data" };

  // 문서 요청만 (이미지·JSON 등은 각자의 캐시 규칙을 따른다)
  if (url.search) return null;
  if (!isPublicPath(url.pathname)) return null;
  if (accept && !accept.includes("text/html")) return null;
  return { ttl: HTML_TTL, kind: "html" };
}

const edgeCacheWorker = {
  async fetch(request, env, ctx) {
    let url;
    try {
      url = new URL(request.url);
    } catch {
      return worker.fetch(request, env, ctx);
    }

    const rule = cacheRule(request, url);
    if (!rule) {
      return worker.fetch(request, env, ctx);
    }

    // 캐시 키 — 쿠키·헤더를 빼고 주소(조건 문자열 포함)와 배포 버전만. 버전이 바뀌면 새 키라 옛 화면이 나오지 않는다.
    const version = env?.CF_VERSION_METADATA?.id || "local";
    const key = new Request(`https://edge-cache.internal/${version}${url.pathname}${url.search}`, { method: "GET" });
    const cache = caches.default;

    const hit = await cache.match(key);
    if (hit) {
      const res = new Response(hit.body, hit);
      res.headers.set("X-Edge-Cache", "HIT");
      return res;
    }

    const response = await worker.fetch(request, env, ctx);
    const type = response.headers.get("content-type") || "";
    // 개인화 응답(Set-Cookie)·오류·캐시하면 안 되는 모양은 캐시하지 않는다
    if (response.status !== 200 || !cacheableType(type) || response.headers.has("set-cookie")) {
      return response;
    }

    const headers = new Headers(response.headers);
    // 브라우저는 5분(데이터는 1분), 엣지는 TTL. 그 사이 요청은 Worker 를 아예 부르지 않는다.
    const browserTtl = rule.kind === "data" ? 60 : 300;
    headers.set("Cache-Control", `public, max-age=${browserTtl}, s-maxage=${rule.ttl}, stale-while-revalidate=86400`);
    // Vary 가 남아 있으면 Cache API 가 헤더별로 다른 항목을 찾는다 — 주소로만 나눠 담는다
    headers.delete("Vary");
    headers.set("X-Edge-Cache", "MISS");
    const out = new Response(response.body, { status: response.status, headers });
    ctx.waitUntil(cache.put(key, out.clone()));
    return out;
  },
};

export default edgeCacheWorker;
