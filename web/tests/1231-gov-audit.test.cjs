// 복지모아 2026-12-31 점검 반영 — 소스·단위 회귀 검사
//   ① llms.txt '최근 올라온 지원사업' 상한 40건으로 확대 (신규·갱신 34건 중 23건만 실리던 문제)
//   ② /open '오늘 마감 · 7일 안 마감' 셈이 겹치지 않게 withinWeek 추가 (edu 와 같은 셈)
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { lib } = require("./_load-ts.cjs");

const web = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(web, p), "utf8");

// ① llms.txt — 하루 신규 30건 + 갱신을 다 덮는 40건 상한
const llmsRoute = read("app/llms.txt/route.ts");
assert.match(llmsRoute, /recentPrograms\(programs, shownSlugs, 40\)/, "최근 글 40건 추출");
assert.match(llmsRoute, /최대 40건, 별도 섹션/, "안내 문구가 실제 상한과 일치");
const llms = lib("llms-programs");
const programs = Array.from({ length: 60 }, (_, i) => ({
  slug: `new-${i + 1}`,
  name: `신규 사업 ${i + 1}`,
  deadline: null,
  application_end: null,
}));
// 마감임박 20건이 먼저 실려도, 오늘 신규 34건이 모두 뒤 목록(40건)에 들어온다
const closing = programs.slice(0, 20).map((p) => p.slug);
const recent = llms.recentPrograms(programs, closing, 40);
assert.equal(recent.length, 40);
assert.ok(programs.slice(20, 54).every((p) => recent.includes(p)), "신규 34건이 모두 최근 목록에 실린다");
assert.equal(llms.recentPrograms(programs, [], undefined).length, 40, "기본 상한도 40건");

// ② /open — 오늘 마감을 '7일 안 마감'에 또 세지 않는다
const openHub = lib("open-hub");
const NOW = new Date("2026-12-03T03:00:00Z"); // KST 2026-12-03 12:00
const rows = [
  { slug: "today", name: "오늘 마감", region: "서울", application_end: "2026-12-03" },
  { slug: "d1", name: "내일 마감", region: "서울", application_end: "2026-12-04" },
  { slug: "d7", name: "7일 뒤 마감", region: "서울", application_end: "2026-12-10" },
  { slug: "d8", name: "8일 뒤 마감", region: "서울", application_end: "2026-12-11" },
];
const hub = openHub.buildOpenHub(rows, NOW);
assert.equal(hub.todayCount, 1);
assert.equal(hub.withinWeek, 2, "내일~D-7 만 — 오늘 마감은 뺀다");
assert.equal(hub.closingSoon.length, 3, "목록은 오늘 포함 D-7 이내");
assert.equal(hub.period.length, 4);
assert.equal(hub.todayCount + hub.withinWeek, 3, "오늘 + 7일 안 = 마감임박 묶음 크기");

// 화면 문구가 withinWeek 를 쓴다
const openPage = read("app/open/page.tsx");
assert.match(openPage, /오늘 마감 \{hub\.todayCount\}건 · 7일 안 마감 \{hub\.withinWeek\}건/, "겹치지 않는 셈으로 표시");
assert.doesNotMatch(openPage, /7일 안 마감 \{hub\.closingSoon\.length\}건/, "closingSoon.length 로 세지 않는다");

console.log("1231 gov audit fixes: ok");
