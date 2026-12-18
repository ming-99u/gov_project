/**
 * Cloudflare Edge 캐시 — 화면 HTML·RSC(프리페치)·공개 데이터(JSON·XML·텍스트)를 CDN 앞단에서 바로 내보낸다.
 *
 * 왜 필요한가 (2026-12-04)
 *  네 사이트는 배포 때 HTML 을 다 만들어 두지만(revalidate=false), 그 HTML 은 OpenNext Worker 가
 *  R2 캐시에서 꺼내 온다. 그래서 요청마다 Worker → R2 왕복이 붙고, Cloudflare 는 Worker 응답을
 *  기본으로 CDN 에 캐시하지 않는다(cf-cache-status 가 비어 있었다). 홈 첫 응답이 1초를 넘던 이유다.
 *
 * 2026-12-17: 공개 API·사이트맵·llms.txt 까지 캐시 대상으로 넓혔다.
 *
 * 2026-12-18: **RSC(클라이언트 프리페치) 응답도 캐시**한다 + 필터 주소 정리.
 *  Cloudflare 메트릭에서 하루 503 188건(원인 `Worker exceeded CPU time limit`, 실패 218건)이 났고,
 *  실패 요청의 절반 이상이 `/open?_rsc=…`·`/category/welfare?_rsc=…` 같은 프리페치였다. 그 요청은
 *  여기서 일부러 Worker 로 넘겨, 방문자 한 명이 사이트를 둘러볼 때마다 수십 번 페이지를 다시 그렸다.
 *  이제 공개 화면의 RSC 응답도 HTML 과 같은 TTL 로 엣지에 담는다(개인화 경로는 그대로 제외).
 *  판단 규칙은 edge-cache-rules.mjs 에 있고(테스트가 직접 부른다), 이 파일은 Worker 를 감싼다.
 *
 * 캐시 키에 배포 버전(CF_VERSION_METADATA.id)을 넣어 두므로, 새 배포가 나가면 새 키로 다시 채우고
 * 옛 항목은 TTL 이 지나며 저절로 빠진다(배포 직후에도 묵은 화면이 남지 않는다).
 *
 * 캐시하지 않는 것 — 절대
 *  · /admin · /auth · /me · /mypage · /community (개인·회원 데이터, 세션 의존)
 *  · 목록 밖의 /api (쓰기·회원 API)
 *  · Origin 헤더가 붙은 요청(다른 사이트에서 부른 CORS 요청) — 출처별로 답이 달라 캐시 키 하나로는 위험하다
 *  · Set-Cookie 가 붙은 응답, 200 이 아닌 응답
 *  · Cache-Control: no-cache/no-store 가 붙은 요청(새로 고침·router.refresh)
 *
 * 이 파일은 wrangler.jsonc 의 main 이다. .open-next/worker.js(OpenNext 산출물)를 감싼다.
 */
import worker from "./.open-next/worker.js";
import { cacheKey, cacheRule, cacheableType, duplicateQueryHeader, filterRedirect } from "./edge-cache-rules.mjs";

// wrangler.jsonc 의 Durable Object 바인딩(NEXT_CACHE_DO_QUEUE — ISR 재생성 큐)은
// 엔트리포인트에서 그 클래스들을 내보내야 배포된다. OpenNext 산출물의 것을 그대로 다시 내보낸다.
export { DOQueueHandler } from "./.open-next/worker.js";

/** 필터 주소(`/open?cat=주거`) → 분야 페이지로 301. 서버가 실제로 거르는 화면으로 보낸다 */
function redirectTo(url) {
  const location = filterRedirect(url);
  if (!location) return null;
  return new Response(null, { status: 301, headers: { Location: location } });
}

const edgeCacheWorker = {
  async fetch(request, env, ctx) {
    let url;
    try {
      url = new URL(request.url);
    } catch {
      return worker.fetch(request, env, ctx);
    }

    const moved = redirectTo(url);
    if (moved) return moved;

    /** 필터 주소는 같은 내용이 여러 주소로 색인되지 않게 noindex 를 붙인다(색인에서만 빼고 링크는 따라가게) */
    const noindex = duplicateQueryHeader(url);
    const withNoindex = (response) => {
      if (!noindex) return response;
      try {
        const copy = new Response(response.body, response);
        copy.headers.set("X-Robots-Tag", noindex);
        return copy;
      } catch {
        return response;
      }
    };

    const rule = cacheRule(request, url);
    if (!rule) {
      return withNoindex(await worker.fetch(request, env, ctx));
    }

    const version = env?.CF_VERSION_METADATA?.id || "local";
    const key = new Request(cacheKey(url, rule, version), { method: "GET" });
    const cache = caches.default;

    const hit = await cache.match(key);
    if (hit) {
      const res = new Response(hit.body, hit);
      res.headers.set("X-Edge-Cache", "HIT");
      return withNoindex(res);
    }

    const response = await worker.fetch(request, env, ctx);
    const type = response.headers.get("content-type") || "";
    // 개인화 응답(Set-Cookie)·오류·캐시하면 안 되는 모양은 캐시하지 않는다
    if (response.status !== 200 || !cacheableType(type) || response.headers.has("set-cookie")) {
      return withNoindex(response);
    }

    const headers = new Headers(response.headers);
    // 브라우저는 5분(데이터는 1분), 엣지는 TTL. 그 사이 요청은 Worker 를 아예 부르지 않는다.
    const browserTtl = rule.kind === "data" ? 60 : 300;
    headers.set("Cache-Control", `public, max-age=${browserTtl}, s-maxage=${rule.ttl}, stale-while-revalidate=86400`);
    // Vary 가 남아 있으면 Cache API 가 헤더별로 다른 항목을 찾는다 — 응답을 가르는 값은 이미 키에 넣었다
    headers.delete("Vary");
    headers.set("X-Edge-Cache", "MISS");
    const out = new Response(response.body, { status: response.status, headers });
    ctx.waitUntil(cache.put(key, out.clone()));
    return withNoindex(out);
  },
};

export default edgeCacheWorker;
