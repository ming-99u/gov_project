/**
 * 엣지 캐시 **판단 규칙** — 어떤 요청을 캐시해도 되는지, 캐시 키를 어떻게 만드는지.
 *
 * 왜 파일을 나눴나 (2026-12-18)
 *  규칙이 edge-cache.mjs 안에 있으면 테스트가 그 파일을 부를 수 없다 — 그 파일은 맨 위에서
 *  OpenNext 산출물(./.open-next/worker.js)을 import 하므로 빌드 전에는 읽히지 않는다. 판단만 순수 함수로
 *  떼어 두면 tests/cpu-1218.test.cjs 가 "RSC 프리페치는 캐시되고 /admin 은 안 된다"를 실제로 확인할 수 있다.
 *
 * 2026-12-18 에 바뀐 것
 *  · Next 클라이언트 프리페치(RSC) 응답도 엣지 캐시한다. 12-18 점검에서 503(CPU 한도 초과) 실패 요청의
 *    절반 이상이 `/open?_rsc=…`·`/category/welfare?_rsc=…`·`/post/…?_rsc=…` 같은 **프리페치 요청**이었다.
 *    그 요청은 엣지 캐시를 일부러 건너뛰어 방문자 한 명이 사이트를 한 번 둘러볼 때마다 수십 번 Worker 가
 *    페이지를 다시 그렸다. 공개 화면의 프리페치 응답은 방문자별로 다르지 않으므로(공개 페이지만 대상)
 *    HTML 과 같은 방식으로 캐시한다.
 *  · 캐시 키에 **RSC 변형**을 넣는다: 프리페치 여부 + Next-Router-State-Tree(어느 화면에서 이동했는지)의 해시.
 *    같은 주소라도 출발 화면이 다르면 Next 가 다른 조각을 돌려주므로, 키가 다르면 다른 항목으로 담는다
 *    (키에 없는 헤더가 응답을 바꾸면 남의 화면 조각을 받게 된다 — 그래서 응답을 바꾸는 헤더는 전부 키에 넣는다).
 *  · 개인화 경로(/admin·/auth·/me·/mypage·/community)와 쓰기 API 는 지금처럼 절대 캐시하지 않는다.
 */
import { SIDO_CATEGORY_SLUGS } from "./lib/category-slugs.mjs";

// ── 캐시 대상 ────────────────────────────────────────────────

/** 공개 화면 — 여기 있는 경로만 엣지 캐시 대상. 조건별 화면(?q=·?cat=)은 HTML 은 캐시하지 않는다 */
export const PUBLIC_PATH = [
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

/**
 * 개인·회원 화면 — 위 목록에 없지만, 나중에 누가 목록에 더하더라도 여기 있는 경로는 캐시하지 않는다.
 * (세션·쿠키에 따라 답이 달라지는 화면이라 캐시 키 하나로는 반드시 위험하다)
 */
export const PRIVATE_PATH = [/^\/admin(\/|$)/, /^\/auth(\/|$)/, /^\/me(\/|$)/, /^\/mypage(\/|$)/, /^\/community(\/|$)/, /^\/api\//];

/**
 * 화면 HTML·RSC 엣지 캐시 유지 시간(초). 자료가 하루 한 번(아침 배포) 바뀌고 캐시 키에 배포 버전이 들어가
 * 배포 때 자동으로 무효화되므로 edu·home 과 같이 24시간으로 둔다(2026-12-26).
 * 1시간이던 때는 배포 뒤 하루 24번 같은 화면을 Worker 가 다시 그려 무료 CPU 한도(10ms)를 넘겼다.
 */
export const HTML_TTL = 86400;

/** 공개 데이터 — 주소(정규식)와 캐시 시간(초) */
export const DATA_RULES = [
  { path: /^\/sitemap\.xml$/, ttl: 3600 },
  { path: /^\/llms\.txt$/, ttl: 3600 },
  { path: /^\/llms-full\.txt$/, ttl: 3600 },
  // 2026-12-22 분할 — 300건씩 나눈 /llms-full-1.txt, -2.txt … 도 1시간 캐시
  { path: /^\/llms-full-\d+\.txt$/, ttl: 3600 },
  { path: /^\/rss\.xml$/, ttl: 1800 },
  { path: /^\/robots\.txt$/, ttl: 3600 },
  { path: /^\/api\/sitemap\/?$/, ttl: 3600 },
  { path: /^\/api\/programs\/?$/, ttl: 600 },
  { path: /^\/api\/stats\/?$/, ttl: 1800 },
  { path: /^\/api\/post\/related\/?$/, ttl: 1800 },
  { path: /^\/api\/post\/[^/]+\/?$/, ttl: 3600 },
  { path: /^\/api\/community\/counts\/?$/, ttl: 120 },
];

export function isPublicPath(pathname) {
  return PUBLIC_PATH.some((re) => re.test(pathname));
}

function isPrivatePath(pathname) {
  return PRIVATE_PATH.some((re) => re.test(pathname));
}

export function dataRule(pathname) {
  return DATA_RULES.find((rule) => rule.path.test(pathname)) ?? null;
}

/** 캐시해도 되는 응답 모양인가 (HTML·RSC·JSON·XML·평문) */
export function cacheableType(type) {
  return (
    type.includes("text/html") ||
    type.includes("text/x-component") || // Next RSC(프리페치) 응답
    type.includes("application/json") ||
    type.includes("application/xml") ||
    type.includes("application/rss+xml") ||
    type.includes("text/plain")
  );
}

// ── RSC(프리페치) 판별 ───────────────────────────────────────

/** 이 요청이 Next 클라이언트 이동·프리페치(RSC) 요청인가 */
export function isRscRequest(request) {
  const headers = request.headers;
  if (headers.get("RSC") === "1") return true;
  if (headers.get("Next-Router-Prefetch") || headers.get("Next-Router-State-Tree")) return true;
  return (headers.get("Accept") || "").includes("text/x-component");
}

/** 짧은 지문(FNV-1a) — 긴 State-Tree 문자열을 캐시 키에 그대로 넣지 않으려고 */
export function fingerprint(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/**
 * 응답을 바꾸는 헤더를 키 하나로 — 프리페치 여부 + 출발 화면(State-Tree).
 * 같은 주소라도 이 둘이 다르면 Next 가 다른 조각을 준다.
 */
export function rscVariant(request) {
  const prefetch = request.headers.get("Next-Router-Prefetch") ? "p" : "n";
  return `${prefetch}:${fingerprint(request.headers.get("Next-Router-State-Tree") || "")}`;
}

// ── 판단 ─────────────────────────────────────────────────────

/**
 * 이 요청의 응답을 엣지에 둘 수 있는가 — 둘 수 있으면 { ttl, kind, variant? } 을 돌려준다.
 * Origin 이 붙은 요청(CORS)은 출처별로 답이 달라 캐시하지 않는다 — 개인 정보가 섞일 여지를 만들지 않는다.
 */
export function cacheRule(request, url) {
  if (request.method !== "GET") return null;
  if (request.headers.get("Origin")) return null;
  if (isPrivatePath(url.pathname)) return null;

  // 방문자가 '새로 고침·다시 불러오기'를 요청한 경우는 담지 않는다 (router.refresh 포함)
  const requestCacheControl = (request.headers.get("Cache-Control") || "").toLowerCase();
  if (requestCacheControl.includes("no-cache") || requestCacheControl.includes("no-store")) return null;

  const data = dataRule(url.pathname);
  if (data) return { ttl: data.ttl, kind: "data" };

  if (isRscRequest(request)) {
    if (isPrivatePath(url.pathname) || !isPublicPath(url.pathname)) return null;
    return { ttl: HTML_TTL, kind: "rsc", variant: rscVariant(request) };
  }

  const accept = request.headers.get("Accept") || "";
  // 문서 요청만 (이미지·JSON 등은 각자의 캐시 규칙을 따른다). 조건별 화면은 캐시하지 않는다
  if (url.search) return null;
  if (!isPublicPath(url.pathname)) return null;
  if (accept && !accept.includes("text/html")) return null;
  return { ttl: HTML_TTL, kind: "html" };
}

/**
 * 캐시 키 주소 — 쿠키·헤더를 빼고 주소와 배포 버전만. 버전이 바뀌면 새 키라 옛 화면이 나오지 않는다.
 * RSC 는 `_rsc`(캐시를 비끼려고 클라이언트가 붙이는 값)를 키에서 빼고, 대신 응답을 가르는 변형을 붙인다.
 */
export function cacheKey(url, rule, version) {
  let search = url.search;
  if (rule.kind === "rsc") {
    const params = new URLSearchParams(url.search);
    params.delete("_rsc");
    search = params.toString() ? `?${params}` : "";
  }
  const tail = rule.variant ? `#${rule.variant}` : "";
  return `https://edge-cache.internal/${version}${url.pathname}${search}${tail}`;
}

/**
 * `/open?cat=주거` 같은 **필터 주소**는 서버가 거르지 않아 `/open` 과 똑같은 전체 목록을 준다(2026-12-18 점검).
 * 공유·크롤러·AI 에이전트가 그 주소를 "주거 전체"로 읽으므로, 분야 페이지(서버가 실제로 거르는 화면)로 301 한다.
 * 분야 페이지가 없는 값은 홈의 분야 필터로 보낸다(사이트가 스스로 쓰는 주소 모양 그대로).
 */
export function filterRedirect(url) {
  if (url.pathname !== "/open" && url.pathname !== "/open/") return null;
  const cat = (url.searchParams.get("cat") || "").trim();
  if (!cat) return null;
  const slug = SIDO_CATEGORY_SLUGS[cat];
  if (slug) return `${url.origin}/category/${slug}`;
  return `${url.origin}/?cat=${encodeURIComponent(cat)}&all=1`;
}

/**
 * 필터 주소(`?cat=`·`?q=`·`?sort=` …)를 그대로 렌더하는 공개 화면에 붙일 머리표.
 * 같은 내용이 여러 주소로 색인되지 않게 noindex — canonical 은 화면이 이미 쿼리 없는 주소로 정한다.
 * (색인에서만 빼고 링크는 따라가게 둔다: follow)
 */
export function duplicateQueryHeader(url) {
  if (url.pathname !== "/open" && url.pathname !== "/open/" && url.pathname !== "/latest" && url.pathname !== "/latest/") return null;
  if (!url.search || url.search === "?") return null;
  if (filterRedirect(url)) return null; // 301 로 보내는 주소에는 붙이지 않는다
  return "noindex, follow";
}
