// 글 한 건 JSON — 쿼리형(/api/post?slug=)과 경로형(/api/post/{slug})이 같은 응답을 준다 (2026-12-16 점검).
//
// 경로형이 404 였다. llms.txt 는 쿼리형만 안내하고 있었지만, REST 모양이 자연스러운 에이전트는
// /api/post/{slug} 로 부르고 404 를 받았다. 두 라우트가 같은 함수(lib/post-api.ts)를 타게 해
// 응답 모양이 갈라지지 않게 한다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const web = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(web, p), "utf8");

// ── 1) 공용 응답 — 두 곳이 같은 모양을 쓴다 ────────────────────
const shared = read("lib/post-api.ts");
assert.match(shared, /export async function postResponse\(/, "lib/post-api.ts 가 postResponse 를 내보낸다");
assert.match(shared, /findPostBySlug/, "1순위는 blog_posts(글)");
assert.match(shared, /findProgramBySlug/, "2순위는 programs 원본(폴백)");
assert.match(shared, /status: 400/, "slug 가 비면 400");
assert.match(shared, /status: 404/, "글을 못 찾으면 404");
assert.match(shared, /source: "post"/, "응답 source 는 post");
assert.match(shared, /source: "program"/, "폴백 응답 source 는 program");

// ── 2) 쿼리형 라우트 — 직접 조회하지 않고 공용 함수로 넘긴다 ──────
const query = read("app/api/post/route.ts");
assert.match(query, /postResponse\(searchParams\.get\("slug"\)\)/, "쿼리형은 ?slug= 를 그대로 넘긴다");
assert.doesNotMatch(query, /findPostBySlug|findProgramBySlug/, "조회 로직을 라우트에 복제하지 않는다");

// ── 3) 경로형 라우트 — /api/post/{slug} ──────────────────────
const byPath = read("app/api/post/[slug]/route.ts");
assert.match(byPath, /params: Promise<\{ slug: string \}>/, "Next 16 의 params 는 Promise 다");
assert.match(byPath, /const \{ slug \} = await params;/, "params 를 await 해서 꺼낸다");
assert.match(byPath, /postResponse\(slug\)/, "경로형도 같은 함수를 탄다");

// 정적 이웃(/api/post/related)이 경로형보다 먼저 잡히는지 — 폴더가 함께 있으면 Next 가 정적 세그먼트를 먼저 쓴다
assert.ok(fs.existsSync(path.join(web, "app/api/post/related/route.ts")), "/api/post/related 는 그대로 있어야 한다");
