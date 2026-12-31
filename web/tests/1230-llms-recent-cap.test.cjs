// 복지모아 2026-12-30 점검 — llms.txt '최근 올라온 지원사업' 상한 15 → 20
//   하루 신규 30건 발행이 이어지면 15건 상한으로는 신규의 절반만 실렸다(12-29 점검 16/31).
//   2026-12-31: 20건으로도 34건 중 23건만 실려(고조회 신규 글 누락) 20 → 40건으로 올렸다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { lib } = require("./_load-ts.cjs");

const web = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(web, p), "utf8");

const route = read("app/llms.txt/route.ts");
assert.match(route, /recentPrograms\(programs, shownSlugs, 40\)/, "최근 글 상한 40건");
assert.match(route, /최근 올라온·갱신된 글\(최대 40건/, "안내 문구가 실제 상한(최대 40건)과 일치");

const llms = lib("llms-programs");
const programs = Array.from({ length: 55 }, (_, i) => ({
  slug: `p-${i + 1}`,
  name: `사업 ${i + 1}`,
  deadline: null,
  application_end: null,
}));
const recent = llms.recentPrograms(programs, ["p-1"], 40);
assert.equal(recent.length, 40, "신규 30건+갱신을 덮도록 40건을 싣는다");
assert.equal(recent[0].slug, "p-2");
assert.equal(recent[39].slug, "p-41");

console.log("1230 llms recent cap: ok");
