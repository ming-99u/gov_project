// 복지모아 2026-12-18 — Workers CPU 한도 초과(503) 대응 (P0) 과 목록·필터 주소 정리 (P2).
//
// 12-18 점검(Cloudflare 메트릭 24시간): 호출 8.7k · 503 188건 · 실패 원인 `Worker exceeded CPU time limit` 218건 ·
// CPU P50 11.7ms(무료 한도 10ms). 실패 요청 스택은 모두 App Router 페이지 렌더였고, 절반 이상이
// `/open?_rsc=…` 같은 Next 프리페치였다. 원인 셋을 여기서 지킨다.
//   1) 레이아웃이 모든 렌더에서 공개 글 747건을 조회·집계했다 → 배포 때 뽑아 둔 JSON 만 읽는다
//   2) 프리페치(RSC) 응답이 엣지 캐시를 건너뛰어 방문자 한 명당 수십 번 렌더했다 → 공개 화면 RSC 도 캐시
//   3) 목록 화면이 한 번에 너무 많은 카드/줄을 그렸다 → 첫 화면 건수를 제한하고 '더 보기·전체 목록'으로 넘긴다
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { lib } = require("./_load-ts.cjs");

const web = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(web, p), "utf8");
/** 주석을 뺀 코드만 본다 — \"예전에는 이렇게 했다\" 설명에 걸리지 않게 */
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");

const loadMjs = (rel) => import(pathToFileURL(path.join(web, rel)).href);

/** 엣지 캐시 규칙이 보는 요청 모양 — fetch Request 와 같은 headers 인터페이스만 있으면 된다 */
function req(method = "GET", headers = {}) {
  const map = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    method,
    headers: {
      get: (name) => map.get(String(name).toLowerCase()) ?? null,
      has: (name) => map.has(String(name).toLowerCase()),
    },
  };
}

// ── 1) 레이아웃은 DB 를 읽지 않는다 ──────────────────────────
test("layout — 렌더마다 공개 글 전체를 조회하지 않는다(바닥글 지역은 배포 때 JSON)", () => {
  const layout = code(read("app/layout.tsx"));
  assert.ok(
    !/getProgramStats/.test(layout),
    "layout 이 getProgramStats 를 부르면 모든 페이지 렌더에 747건 조회·집계가 얹힌다(503 원인)",
  );
  assert.ok(!/from "@\/lib\/stats"/.test(layout), "layout 은 목록 통계(lib/stats)를 읽지 않는다");
  assert.match(layout, /from "@\/lib\/footer-regions"/, "바닥글 지역은 배포 때 뽑아 둔 lib/footer-regions 를 쓴다");
  assert.ok(
    !/export default async function RootLayout/.test(layout),
    "레이아웃이 async 가 되면 다시 await(DB) 를 부르게 된다 — 동기 컴포넌트로 둔다",
  );
});

test("footerRegions — DB 표기를 시도 약칭으로 모아 글 많은 순 8곳", () => {
  const { footerRegions, DEFAULT_FOOTER_REGIONS } = lib("footer-regions");
  const picked = footerRegions(8, {
    as_of: "2026-12-18",
    regions: { 전국: 217, 경기: 102, 전남: 60, 서울: 56, 경남: 46, 전북: 41, 충남: 34, 충북: 32, 강원: 31, 제주: 4, 제주도: 12 },
  });
  assert.equal(picked.length, 8);
  assert.equal(picked[0], "경기");
  assert.ok(!picked.includes("전국"), "전국은 지역 링크가 아니다(/region/전국 은 404)");
  // 제주(4) + 제주도(12) = 16 — 같은 지역이 두 칸으로 나뉘지 않는다
  assert.equal(new Set(picked).size, picked.length);
  assert.deepEqual(footerRegions(8, { regions: {} }), DEFAULT_FOOTER_REGIONS, "값이 비면 예전 목록으로 물러난다");
});

test("footer-regions.json — 배포 전 스크립트가 만드는 파일이 있다", () => {
  const snapshot = JSON.parse(read("lib/footer-regions.json"));
  assert.match(String(snapshot.as_of), /^\d{4}-\d{2}-\d{2}$/, "as_of 가 없으면 언제 값인지 알 수 없다");
  assert.ok(Object.keys(snapshot.regions).length > 0, "지역이 하나도 없으면 바닥글이 빈다");
  assert.match(read("package.json"), /scripts\/footer-regions\.mjs/, "prebuild 가 배포 전에 이 파일을 갱신해야 한다");
});

// ── 2) 프리페치(RSC) 응답도 엣지 캐시 ────────────────────────
test("edge cache — 공개 화면의 RSC 프리페치를 캐시한다", async () => {
  const rules = await loadMjs("edge-cache-rules.mjs");
  const url = new URL("https://gov.mmiinngg.com/open?_rsc=abc123");
  const rule = rules.cacheRule(req("GET", { RSC: "1", "Next-Router-Prefetch": "1", "Next-Router-State-Tree": "tree-a" }), url);
  assert.ok(rule, "프리페치는 12-18 이전에 캐시를 건너뛰어 방문자 한 명당 수십 번 렌더를 일으켰다");
  assert.equal(rule.kind, "rsc");
  assert.ok(rule.ttl >= 600, `RSC 캐시 TTL 이 너무 짧다: ${rule.ttl}`);
});

test("edge cache — 개인·회원 화면의 RSC 는 절대 캐시하지 않는다", async () => {
  const rules = await loadMjs("edge-cache-rules.mjs");
  const headers = { RSC: "1", "Next-Router-Prefetch": "1", "Next-Router-State-Tree": "t" };
  for (const p of ["/admin", "/admin/programs", "/auth/login", "/me", "/mypage", "/community", "/api/bookmarks"]) {
    assert.equal(rules.cacheRule(req("GET", headers), new URL(`https://gov.mmiinngg.com${p}?_rsc=1`)), null, `${p} 는 캐시하면 안 된다`);
  }
  // 세션·개인화 응답은 그대로 통과 (Set-Cookie 는 Worker 가 따로 거른다)
  assert.match(read("edge-cache.mjs"), /has\("set-cookie"\)/, "Set-Cookie 응답은 캐시하지 않는다");
});

test("edge cache — 키에 프리페치 여부·출발 화면(State-Tree)이 들어간다", async () => {
  const rules = await loadMjs("edge-cache-rules.mjs");
  const url = new URL("https://gov.mmiinngg.com/open?_rsc=abc");
  const keyOf = (headers) => rules.cacheKey(url, rules.cacheRule(req("GET", { RSC: "1", ...headers }), url), "v1");

  const k1 = keyOf({ "Next-Router-State-Tree": "tree-a" });
  const k2 = keyOf({ "Next-Router-State-Tree": "tree-b" });
  const k3 = keyOf({ "Next-Router-Prefetch": "1", "Next-Router-State-Tree": "tree-a" });
  assert.notEqual(k1, k2, "출발 화면이 다르면 Next 가 다른 조각을 준다 — 키가 같으면 남의 화면 조각을 받는다");
  assert.notEqual(k1, k3, "프리페치 응답과 이동 응답은 모양이 다르다");
  assert.ok(!k1.includes("_rsc"), "캐시를 비끼려고 붙는 _rsc 는 키에서 빼야 적중한다");
  assert.match(k1, /\/v1\/open/);
});

test("edge cache — 조건 주소 HTML·새로 고침·CORS 는 캐시하지 않는다", async () => {
  const rules = await loadMjs("edge-cache-rules.mjs");
  const html = { Accept: "text/html,application/xhtml+xml" };
  assert.equal(rules.cacheRule(req("GET", html), new URL("https://gov.mmiinngg.com/open?cat=%EC%A3%BC%EA%B1%B0")), null);
  assert.equal(rules.cacheRule(req("GET", { ...html, "Cache-Control": "no-cache" }), new URL("https://gov.mmiinngg.com/open")), null);
  assert.equal(rules.cacheRule(req("GET", { ...html, Origin: "https://example.com" }), new URL("https://gov.mmiinngg.com/open")), null);
  assert.equal(rules.cacheRule(req("POST", html), new URL("https://gov.mmiinngg.com/open")), null);
  const ok = rules.cacheRule(req("GET", html), new URL("https://gov.mmiinngg.com/open"));
  assert.equal(ok.kind, "html");
});

// ── 3) 필터 주소 정리 (P2) ──────────────────────────────────
test("filterRedirect — /open?cat=주거 는 분야 페이지(서버가 거르는 화면)로 보낸다", async () => {
  const { filterRedirect } = await loadMjs("edge-cache-rules.mjs");
  assert.equal(filterRedirect(new URL("https://gov.mmiinngg.com/open?cat=%EC%A3%BC%EA%B1%B0")), "https://gov.mmiinngg.com/category/housing");
  assert.equal(filterRedirect(new URL("https://gov.mmiinngg.com/open?cat=%EC%B2%AD%EB%85%84")), "https://gov.mmiinngg.com/category/youth");
  assert.equal(
    filterRedirect(new URL("https://gov.mmiinngg.com/open?cat=%EB%AA%A8%EB%A5%B4%EB%8A%94%EB%B6%84%EC%95%BC")),
    "https://gov.mmiinngg.com/?cat=%EB%AA%A8%EB%A5%B4%EB%8A%94%EB%B6%84%EC%95%BC&all=1",
  );
  assert.equal(filterRedirect(new URL("https://gov.mmiinngg.com/open")), null, "분야 없는 /open 은 그대로 둔다");
  assert.equal(filterRedirect(new URL("https://gov.mmiinngg.com/category/housing?cat=%EC%A3%BC%EA%B1%B0")), null);
});

test("duplicateQueryHeader — 필터 주소는 색인에서만 뺀다(링크는 따라가게)", async () => {
  const { duplicateQueryHeader } = await loadMjs("edge-cache-rules.mjs");
  assert.equal(duplicateQueryHeader(new URL("https://gov.mmiinngg.com/open?q=%EC%B2%AD%EB%85%84")), "noindex, follow");
  assert.equal(duplicateQueryHeader(new URL("https://gov.mmiinngg.com/latest?utm_source=x")), "noindex, follow");
  assert.equal(duplicateQueryHeader(new URL("https://gov.mmiinngg.com/open")), null);
  assert.equal(duplicateQueryHeader(new URL("https://gov.mmiinngg.com/open?cat=%EC%A3%BC%EA%B1%B0")), null, "301 로 보내는 주소에는 붙이지 않는다");
});

test("분야 사본(lib/category-slugs.mjs) — lib/site.ts 의 분야 페이지와 같은 값", () => {
  const site = lib("site");
  const map = require(path.join(web, "lib", "category-slugs.mjs")).SIDO_CATEGORY_SLUGS;
  for (const page of site.CATEGORY_PAGES) {
    assert.equal(map[page.category], page.slug, `${page.category} 슬러그가 사본과 다르다`);
  }
  assert.equal(Object.keys(map).length, site.CATEGORY_PAGES.length, "분야가 늘었는데 Worker 사본이 빠졌다");
});

// ── 4) 목록 화면 첫 그림 건수 제한 ──────────────────────────
test("/open — 마감일 있는 공고는 24건까지만 그리고 나머지는 전체 목록으로", () => {
  const src = code(read("app/open/page.tsx"));
  const first = Number((src.match(/const PERIOD_FIRST = (\d+);/) || [])[1]);
  assert.ok(first >= 24 && first <= 40, `첫 화면 건수는 24~40 사이여야 한다(지금 ${first})`);
  assert.match(src, /hub\.period\.slice\(0, PERIOD_FIRST\)/);
});

test("/latest — 마감 임박·새 소식 각 12장까지만 그린다(343KB → 목록 첫 화면 크기)", () => {
  const src = code(read("app/latest/page.tsx"));
  const first = Number((src.match(/const FIRST = (\d+);/) || [])[1]);
  assert.ok(first >= 10 && first <= 20, `묶음당 첫 그림 수가 범위를 벗어났다(지금 ${first})`);
  assert.match(src, /closingShown = closing\.slice\(0, FIRST\)/);
  assert.match(src, /freshShown = fresh\.slice\(0, FIRST\)/);
});
