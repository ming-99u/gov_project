// 운영자 화면(/admin)이 Workers 무료 CPU 10ms 를 넘기지 않게 — 무거운 집계는 짧게 캐시한다 (2026-12-16 점검).
//
// 오늘 Cloudflare 로그에 /admin '자원 한도 초과'(1102) 4건. 원인 후보 1순위는 화면이 매 요청마다
// program_staging(9천 행대)를 1,000행씩 끝까지 읽어 JSON 을 파싱한 것(왕복 10번 + 객체 9천 개)이다.
// 그래서 (1) 집계는 lib/ttl-cache 로 1분 캐시하고, (2) 운영자가 ?fresh=1 로 바로 다시 읽을 수 있게 했다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { lib } = require("./_load-ts.cjs");

const web = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(web, p), "utf8");

// ── 1) ttl-cache 동작 ─────────────────────────────────────────
const { ttlCache } = lib("ttl-cache");
let now = 1_000_000;
const cache = ttlCache(60_000, () => now);

assert.equal(cache.get(), null, "담은 적이 없으면 null");
cache.set("v1");
assert.equal(cache.get(), "v1", "담은 값은 바로 돌려준다");
assert.equal(cache.peek(), "v1", "peek 은 나이와 상관없이 마지막 값");
now += 59_999;
assert.equal(cache.get(), "v1", "TTL 안이면 그대로");
now += 2;
assert.equal(cache.get(), null, "TTL 이 지나면 null — 다시 읽으라는 뜻");
assert.equal(cache.peek(), "v1", "TTL 이 지나도 peek 은 남은 값을 준다(오류 때 물러설 곳)");
cache.set("v2");
assert.equal(cache.get(true), null, "fresh=true 면 TTL 안이어도 다시 읽는다");
assert.equal(cache.at(), now, "담은 시각을 남긴다");
cache.reset();
assert.equal(cache.peek(), null, "reset 은 비운다");

// ── 2) 운영자 집계 — 1분 캐시 + 실패 시 지난 값 ──────────────────
const db = read("lib/db.ts");
const overview = db.slice(db.indexOf("export async function getAdminOverview"), db.indexOf("async function loadAdminOverview"));
assert.ok(overview.length > 0, "lib/db.ts 에 getAdminOverview 가 없다");
assert.match(db, /const ADMIN_OVERVIEW_TTL_MS = 60_000;/, "운영자 집계 캐시는 60초");
assert.match(overview, /overviewCache\.get\(opts\.fresh\)/, "fresh 면 캐시를 건너뛴다");
assert.match(overview, /overviewCache\.set\(value\)/, "읽은 값은 캐시에 담는다");
assert.match(overview, /overviewCache\.peek\(\)/, "다시 읽다 실패하면 지난 값을 보여 준다(화면을 통째로 비우지 않는다)");
assert.match(db, /export function resetAdminOverviewCacheForTests/, "테스트가 캐시를 비울 수 있어야 한다");

// ── 3) CF 지표 — 같은 캐시를 쓰고 fresh 를 존중한다 ──────────────
const cf = read("lib/cf-analytics.ts");
assert.match(cf, /const metricsCache = ttlCache<CfMetrics>\(CACHE_MS\);/, "CF 지표도 ttl-cache");
assert.match(cf, /metricsCache\.get\(opts\.fresh\)/, "fresh 면 CF 를 다시 부른다");

// ── 4) 화면은 캐시된 조회만 쓴다 (매 요청 무거운 집계 금지) ────────
const page = read("app/admin/page.tsx");
assert.match(page, /getAdminOverview\(\{ fresh \}\)/, "/admin 은 getAdminOverview({ fresh }) 로 부른다");
assert.match(page, /getCfMetrics\(\{ fresh \}\)/, "/admin 은 getCfMetrics({ fresh }) 로 부른다");
assert.match(page, /searchParams: Promise<\{ fresh\?: string \}>/, "?fresh=1 을 받는다");
assert.doesNotMatch(page, /getAdminOverview\(\s*\)/, "캐시를 건너뛰는 무인자 호출을 남기지 않는다");
assert.match(page, /\/admin\?fresh=1/, "화면에서 바로 다시 읽을 수 있게 링크를 둔다");
