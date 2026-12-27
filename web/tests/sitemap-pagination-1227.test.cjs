// 사이트맵·프리렌더 1,000행 상한 (2026-12-27 점검)
//
// 12-27 라이브: /api/stats 공개 1,014건인데 사이트맵 /post/ 는 996건 — 오래된 18건이 빠졌다.
// 원인은 listSitemapPrograms() 의 `.limit(5000)` 한 번 조회가 PostgREST max-rows(기본 1,000)에서
// 조용히 잘린 것. 같은 깔의 조회 5개(countProgramsByDistrict·countProgramsByRegionCategory·
// listProgramsBySigungu·listFormProgramSlugs·listLatestAndClosing)도 1,000행에서 잘리고 있었다.
//
// 이 테스트가 지키는 것:
//   1) 여섯 조회가 모두 1,000행씩 range 로 끝까지 읽는다(소스 확인)
//   2) 1,000행을 넘는 mock 데이터(1,250건)로 실제 호출했을 때 누락이 0건이다
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const web = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(web, p), "utf8");
/** 주석을 뺀 코드만 본다 */
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");

// ── 1) 소스 — 여섯 조회가 페이지 루프(range)와 id 고정 정렬을 쓴다 ──────────
const dbSrc = read("lib/db.ts");

function fnSection(signature) {
  const start = dbSrc.indexOf(signature);
  assert.ok(start >= 0, `lib/db.ts 에서 ${signature} 를 찾지 못했습니다`);
  const rest = dbSrc.slice(start);
  const end = rest.indexOf("\nexport ", 10);
  return code(end < 0 ? rest : rest.slice(0, end));
}

const PAGED = [
  ["export async function listSitemapPrograms", "listSitemapPrograms"],
  ["export async function countProgramsByDistrict", "countProgramsByDistrict"],
  ["export async function countProgramsByRegionCategory", "countProgramsByRegionCategory"],
  ["export const listProgramsBySigungu = cache(async function listProgramsBySigungu", "listProgramsBySigungu"],
  ["export async function listFormProgramSlugs", "listFormProgramSlugs"],
  ["export async function listLatestAndClosing", "listLatestAndClosing"],
];

for (const [signature, name] of PAGED) {
  const section = fnSection(signature);
  assert.match(section, /readAllPages</, `${name}: readAllPages 로 1,000행씩 끝까지 읽어야 한다`);
  assert.match(section, /\.range\(from, to\)/, `${name}: .range(from, to) 로 장을 이어 읽어야 한다`);
  assert.ok(!/\.limit\(/.test(section), `${name}: 한 번에 .limit() 으로 잘라 읽으면 PostgREST 1,000행 상한에 걸린다`);
  assert.match(section, /\.order\("id"/, `${name}: 장 경계에서 순서가 흔들리지 않게 정렬에 id 를 더한다`);
}

// readAllPages — 요청 장이 남은 상한을 넘지 않는다
const readAll = code(dbSrc.slice(dbSrc.indexOf("async function readAllPages"), dbSrc.indexOf("const ADMIN_OVERVIEW_TTL_MS")));
assert.match(readAll, /Math\.min\(PAGE, cap - out\.length\)/, "마지막 장은 남은 상한만큼만 요청한다");
assert.match(readAll, /rows\.length < size\) break;/, "받은 행이 요청한 장보다 적으면 끝난다");

// ── 2) 1,000행 초과 mock — 실제 호출 누락 0건 ────────────────────────────────
process.env.SUPABASE_URL = process.env.SUPABASE_URL || "http://mock.supabase.test";
process.env.SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || "test-key";
const { lib } = require("./_load-ts.cjs");
const db = lib("db");

const N = 1250;
const CATEGORIES = ["복지", "주거", "출산", "청년", "교육", "고용"];
const kstDateDaysAgo = (days) =>
  new Date(Date.now() + 9 * 3600e3 - days * 864e5).toISOString().slice(0, 10);

const rows = Array.from({ length: N }, (_, i) => ({
  id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
  name: `페이지네이션 지원사업 ${i}`,
  slug: `pagination-test-${String(i).padStart(4, "0")}`,
  category: CATEGORIES[i % CATEGORIES.length],
  region: "서울",
  district: "강남구",
  status: "visible",
  summary: "요약",
  target: "전체",
  amount: "10만원",
  apply_method: "온라인",
  url: "https://example.com",
  deadline: "상시",
  application_end: null,
  application_start: kstDateDaysAgo(2),
  registered_at: kstDateDaysAgo(2),
  created_at: new Date(Date.now() - i * 60_000).toISOString(),
  collected_at: new Date(Date.now() - i * 60_000).toISOString(),
  source_updated_at: null,
  guide: { forms: [{ name: "신청서" }] },
}));

const calls = [];
const realFetch = global.fetch;
global.fetch = async (input) => {
  const url = new URL(String(input));
  const entry = {
    path: url.pathname,
    offset: Number(url.searchParams.get("offset") ?? "0"),
    limit: Number(url.searchParams.get("limit") ?? "0"),
  };
  calls.push(entry);
  let body = [];
  if (url.pathname.endsWith("/programs")) {
    // PostgREST max-rows 기본 1,000 — 요청이 1,000을 넘어도 1,000행만 돌려준다
    const size = Math.min(entry.limit || 1000, 1000);
    body = rows.slice(entry.offset, entry.offset + size);
  }
  return {
    ok: true,
    status: 200,
    statusText: "OK",
    headers: { get: () => null },
    text: async () => JSON.stringify(body),
  };
};

const programCalls = () => calls.filter((c) => c.path.endsWith("/programs"));

(async () => {
  try {
    // 1) 사이트맵 — 1,250건 전부, 중복 0
    calls.length = 0;
    const sitemap = await db.listSitemapPrograms();
    assert.equal(sitemap.length, N, `사이트맵은 공개 ${N}건을 전부 담아야 한다 — 오래된 글 ${N - 1000}건이 빠지면 안 된다`);
    assert.equal(new Set(sitemap.map((r) => r.slug)).size, N, "사이트맵 슬러그가 겹치면 안 된다");
    assert.deepEqual(
      programCalls().map((c) => [c.offset, c.limit]),
      [[0, 1000], [1000, 1000]],
      "1,000행씩 두 장으로 나눠 읽는다"
    );

    // 2) 지역×분야 건수 — 합계가 1,250건
    calls.length = 0;
    const grid = await db.countProgramsByRegionCategory();
    const gridTotal = Object.values(grid).reduce((sum, byCat) => sum + Object.values(byCat).reduce((a, b) => a + b, 0), 0);
    assert.equal(gridTotal, N, `지역×분야 건수 합계 ${gridTotal} — 1,000행에서 잘려 과소 집계되면 안 된다`);
    assert.equal(grid["서울"]["복지"], 209, "분야별 건수도 전체를 세어야 한다(1,250건 ÷ 6분야)");
    assert.equal(programCalls().length, 2, "두 장으로 나눠 읽는다");

    // 3) 시군구별 건수 — 서울 강남구 1,250건
    calls.length = 0;
    const districts = await db.countProgramsByDistrict();
    assert.equal(districts["서울"]["강남구"], N, "시군구 건수가 1,000에서 잘리면 안 된다");
    assert.equal(programCalls().length, 2, "두 장으로 나눠 읽는다");

    // 4) 시군구 허브 목록 — 강남구 1,250건 + 서울 전체 대상 0건
    calls.length = 0;
    const hub = await db.listProgramsBySigungu("서울", "강남구");
    assert.equal(hub.local.length, N, "시군구 허브 목록이 1,000에서 잘리면 안 된다");
    assert.equal(hub.sidoWide.length, 0, "시도 전체 대상 사업은 없다");

    // 5) 서식 글 목록 — 기본 상한(10,000)까지 1,250건 전부, 상한을 주면 그만큼만
    calls.length = 0;
    const formSlugs = await db.listFormProgramSlugs();
    assert.equal(formSlugs.length, N, "서식 있는 글 1,000건이 넘어도 목록에 빠지면 안 된다");
    calls.length = 0;
    const capped = await db.listFormProgramSlugs(1200);
    assert.equal(capped.length, 1200, "상한을 주면 그 건수에서 멈춘다");
    assert.equal(programCalls().at(-1).limit, 200, "마지막 장은 남은 200건만 요청한다");

    // 6) 새 소식 — 이번 주 신규 1,250건, 마감 임박 0건
    calls.length = 0;
    const latest = await db.listLatestAndClosing(7);
    assert.equal(latest.freshTotal, N, `이번 주 새 소식 ${latest.freshTotal} — 1,000행에서 잘리면 안 된다`);
    assert.equal(latest.closingTotal, 0, "마감 임박(7일 내) 글은 없다");
    assert.equal(latest.fresh.length, 30, "목록은 30건에서 자른다");
  } finally {
    global.fetch = realFetch;
  }
  console.log("sitemap-pagination-1227: ok");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
