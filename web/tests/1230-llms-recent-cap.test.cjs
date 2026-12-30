// 복지모아 2026-12-30 점검 — llms.txt '최근 올라온 지원사업' 상한 15 → 20
//   하루 신규 30건 발행이 이어지면 15건 상한으로는 신규의 절반만 실렸다(12-29 점검 16/31).
//   20건으로 늘려 커버리지를 올리고, 안내 문구(최대 20건)도 실제 상한과 맞춘다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { lib } = require("./_load-ts.cjs");

const web = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(web, p), "utf8");

const route = read("app/llms.txt/route.ts");
assert.match(route, /recentPrograms\(programs, shownSlugs, 20\)/, "최근 글 상한 20건");
assert.match(route, /최근 올라온·갱신된 글\(최대 20건/, "안내 문구가 실제 상한(최대 20건)과 일치");

const llms = lib("llms-programs");
const programs = Array.from({ length: 35 }, (_, i) => ({
  slug: `p-${i + 1}`,
  name: `사업 ${i + 1}`,
  deadline: null,
  application_end: null,
}));
const recent = llms.recentPrograms(programs, ["p-1"], 20);
assert.equal(recent.length, 20, "신규 30건이어도 20건을 싣는다");
assert.equal(recent[0].slug, "p-2");
assert.equal(recent[19].slug, "p-21");

console.log("1230 llms recent cap: ok");
