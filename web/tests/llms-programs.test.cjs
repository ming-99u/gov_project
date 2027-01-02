// lib/llms-programs.ts — /llms.txt · /llms-full.txt 한 줄 형식 (2026-12-14 분할)
const test = require("node:test");
const assert = require("node:assert/strict");
const { lib } = require("./_load-ts.cjs");

const llms = lib("llms-programs");

const SITE = "https://gov.mmiinngg.com";
const NOW = new Date("2026-12-14T03:00:00Z"); // KST 2026-12-14 12:00

/**
 * 오늘(KST)에서 `days` 일 뒤 날짜.
 * 2026-12-19: 이 테스트는 마감일을 `2026-12-18` 로 박아 두고 `마감임박`을 기대했다 — 그날이 지나면
 * (실제로 12-19 아침) 코드는 맞는데 테스트만 실패해 CI 가 빨간불이 된다. 날짜는 오늘 기준으로 만든다.
 */
const kstDateAfter = (days) => {
  const kst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const d = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() + days));
  return d.toISOString().slice(0, 10);
};
const SOON = kstDateAfter(4); // 마감임박(7일 이내)

const base = {
  slug: "seoul-youth-rent",
  name: "서울 청년 전세자금대출 이자 [지원]",
  category: "주거",
  region: "서울",
  district: "관악구",
  summary: "- 청년 1인 가구 전세자금대출 이자 지원\n- 최대 20만원",
  amount: "- 월 최대 20만원을 12개월까지 줘요. 자세한 조건은 공고문 참고",
  deadline: null,
  application_end: SOON,
};

test("programLine — 마감·한도·지역·요약·계산기를 한 줄에 담는다", () => {
  const line = llms.programLine(base, SITE);
  assert.match(line, /^- \[서울 청년 전세자금대출 이자 \(지원\)\]\(https:\/\/gov\.mmiinngg\.com\/post\/seoul-youth-rent\): /);
  assert.ok(line.includes(`${SOON} 마감`), `마감일이 그대로 들어가야 한다: ${line}`);
  assert.match(line, /지원 월 최대 20만원을 12개월까지 줘요 ·/); // 문장이 끝나는 곳에서 자른다
  assert.match(line, /서울 관악구/);
  assert.match(line, /마감임박/);
  assert.match(line, /함께: \[전세대출 한도·이자 계산기\]/);
});

test("programLine — 마감일이 없으면 상시·기한 확인, 지역이 전국이면 전국", () => {
  const line = llms.programLine({ ...base, name: "서울 청년 월세 지원", summary: "월세를 지원해요", region: "전국", district: null, application_end: null, category: null }, SITE);
  assert.match(line, /상시·기한 확인/);
  assert.match(line, / · 전국 · /);
  assert.doesNotMatch(line, /함께:/); // 맞는 계산기가 없으면 링크를 붙이지 않는다
});

test("isClosingSoon — 7일 안(오늘 포함)만 마감임박, 지난 날짜는 아니다", () => {
  // 기준일(NOW, KST 2026-12-14)에 고정한 날짜로 본다 — base 의 마감일은 오늘 기준이라 여기서 섞으면 안 된다
  assert.equal(llms.isClosingSoon({ ...base, application_end: "2026-12-14" }, NOW), true); // 오늘
  assert.equal(llms.isClosingSoon({ ...base, application_end: "2026-12-21" }, NOW), true); // 7일 뒤
  assert.equal(llms.isClosingSoon({ ...base, application_end: "2026-12-22" }, NOW), false); // 8일 뒤
  assert.equal(llms.isClosingSoon({ ...base, application_end: "2026-12-13" }, NOW), false); // 지남
  assert.equal(llms.isClosingSoon({ ...base, application_end: null, deadline: null }, NOW), false);
});

test("programEnd — 마감 칸이 비면 마감 문구의 마지막 날짜를 쓴다", () => {
  assert.equal(llms.programEnd({ ...base, application_end: null, deadline: "2026-12-11 ~ 2026-12-17" }), "2026-12-17");
  assert.equal(llms.programEnd({ ...base, application_end: null, deadline: "상시모집" }), null);
});

test("recentPrograms — 이미 보여 준 slug 는 빼고 최신 수집 순으로 limit 건만 (2026-12-29)", () => {
  const programs = Array.from({ length: 25 }, (_, i) => ({ ...base, slug: `p-${i + 1}`, name: `사업 ${i + 1}` }));
  const recent = llms.recentPrograms(programs, ["p-1", "p-3"], 15);
  assert.equal(recent.length, 15);
  assert.equal(recent[0].slug, "p-2");
  assert.ok(!recent.some((p) => p.slug === "p-1" || p.slug === "p-3"));
  assert.equal(recent[14].slug, "p-17");
  assert.equal(llms.recentPrograms(programs, new Set(["p-1"]), 2).map((p) => p.slug).join(","), "p-2,p-3");
  assert.deepEqual(llms.recentPrograms([], [], 15), []);
  assert.equal(llms.recentPrograms(programs, [], 15).length, 15);
});
