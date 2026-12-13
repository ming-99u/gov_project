// 건수 일치 (2026-12-13) — 홈 히어로·분야 칩·`/api/stats`·`/open` 이 같은 목록에서 나오는지.
//
// 2026-12-13 점검: 공개 글이 607건이 됐는데 `/api/stats`·`/open` 은 597건이었다. 원인은 조회 상한
// `OPEN_HUB_LIMIT=600` — 마감일이 없는 상시 공고(정렬상 맨 뒤) 7건을 아예 읽지 않았고, 읽은 600건 중
// 화면 필터(중복·마감)에서 3건이 빠졌다. 상한은 "무한정 읽지 않는다"는 안전장치여야 하고,
// 세는 곳과 보여 주는 곳은 같은 함수(listOpenHubPrograms) 하나를 써야 한다.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { lib } = require("./_load-ts.cjs");

const openHub = lib("open-hub");
const site = lib("site");
const dbSrc = fs.readFileSync(path.join(__dirname, "..", "lib", "db.ts"), "utf8");
const statsSrc = fs.readFileSync(path.join(__dirname, "..", "lib", "stats.ts"), "utf8");

test("OPEN_HUB_LIMIT — 실제 공개 건수(수백~)보다 넉넉한 안전장치", () => {
  assert.ok(openHub.OPEN_HUB_LIMIT >= 2000, `상한이 너무 낮다: ${openHub.OPEN_HUB_LIMIT}`);
});

test("listOpenHubPrograms — 한 쿼리 .limit 이 아니라 나눠 읽기(range)로 끝까지 가져온다", () => {
  const fn = dbSrc.slice(dbSrc.indexOf("export async function listOpenHubPrograms"));
  const body = fn.slice(0, fn.indexOf("\n}"));
  assert.match(body, /\.range\(from, to\)/, "range 로 페이지를 이어 읽어야 한다");
  assert.ok(!/\.limit\(limit\)/.test(body), "한 번에 limit 로 잘라 읽으면 상한을 넘는 날 또 어긋난다");
  assert.match(body, /\.order\("id"/, "페이지 경계에서 순서가 흔들리지 않게 정렬 키에 id 를 더한다");
});

test("stats — 상한을 따로 두지 않고 listOpenHubPrograms 결과를 그대로 센다", () => {
  assert.match(statsSrc, /listOpenHubPrograms\(\)/, "같은 목록을 세야 /open 과 숫자가 같다");
  // 주석(설명)은 빼고 코드만 본다
  const code = statsSrc.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.ok(!/OPEN_HUB_LIMIT/.test(code), "stats 가 상한을 따로 알면 또 갈린다");
});

test("dotJoin — 구분점이 다음 줄 맨 앞에 홀로 서지 않게 줄바꿈 없는 공백으로 잇는다", () => {
  assert.equal(site.dotJoin(["서울", "강남구", "육아"]), "서울\u00a0· 강남구\u00a0· 육아");
  assert.equal(site.dotJoin(["서울", null, "", false, "육아"]), "서울\u00a0· 육아");
  assert.ok(!site.dotJoin(["서울", "육아"]).includes(" · "), "보통 공백으로 이으면 좁은 화면에서 '·'만 남는다");
});

test("buildOpenHub — 600건을 넘는 목록도 잘리지 않고 전부 센다", () => {
  const rows = Array.from({ length: 657 }, (_, i) => ({
    slug: `p${i}`,
    name: `지원 ${i}`,
    region: "서울",
    application_end: null,
    deadline: "상시",
  }));
  const hub = openHub.buildOpenHub(rows, new Date("2026-12-13T03:00:00Z"));
  assert.equal(hub.total, 657);
  assert.equal(hub.always, 657);
});
