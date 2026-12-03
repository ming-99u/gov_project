// 마감·보관 통일: 목록·검색·사이트맵이 status='expired' 와 "종료일이 지난 글"을 둘 다 거르는지
const test = require("node:test");
const assert = require("node:assert/strict");
const { lib } = require("./_load-ts.cjs");

const deadline = lib("deadline");
const openHub = lib("open-hub");

const NOW = new Date("2026-12-03T03:00:00Z"); // KST 2026-12-03 12:00

test("kstToday — 러너가 UTC 여도 한국 날짜", () => {
  assert.equal(deadline.kstToday(NOW), "2026-12-03");
  // UTC 22:30 은 KST 로 이미 다음 날
  assert.equal(deadline.kstToday(new Date("2026-12-03T22:30:00Z")), "2026-12-04");
});

test("isPastEnd — 종료일이 오늘보다 앞서면 지난 것, 오늘·상시는 아님", () => {
  assert.equal(deadline.isPastEnd("2026-12-02", null, NOW), true);
  assert.equal(deadline.isPastEnd("2026-12-03", null, NOW), false); // 오늘 마감은 살아 있다
  assert.equal(deadline.isPastEnd(null, "상시 모집", NOW), false);
  assert.equal(deadline.isPastEnd(null, null, NOW), false);
  // 종료일 칸이 비어 있어도 마감 문구의 마지막 날짜로 본다
  assert.equal(deadline.isPastEnd(null, "2026-11-02 ~ 2026-11-20", NOW), true);
  assert.equal(deadline.isPastEnd(null, "2026-11-02 ~ 2026-12-20", NOW), false);
});

test("openEndFilter — 종료일 없는 글은 남기고 지난 글만 DB 에서 뺀다", () => {
  assert.equal(deadline.openEndFilter("2026-12-03"), "application_end.is.null,application_end.gte.2026-12-03");
});

test("buildOpenHub — 마감된 글은 빠지고 묶음·건수가 맞는다", () => {
  const rows = [
    { slug: "a", name: "청년 월세", category: "주거", region: "서울", district: "관악구", application_end: "2026-12-05" },
    { slug: "b", name: "어르신 일자리", category: "기타복지", region: "서울", application_end: "2026-12-10" },
    { slug: "c", name: "전국 상시 지원", category: "주거", region: "전국", application_end: null, deadline: "상시" },
    { slug: "closed", name: "지난 공고", region: "서울", application_end: "2026-12-01" },
    { slug: null, name: "슬러그 없음", region: "서울", application_end: "2026-12-30" },
  ];
  const hub = openHub.buildOpenHub(rows, NOW);
  assert.equal(hub.total, 3); // closed·슬러그 없음 제외
  assert.deepEqual(hub.closingSoon.map((i) => i.slug), ["a", "b"]); // D-7 이내
  assert.equal(hub.todayCount, 0);
  assert.equal(hub.always, 1);
  assert.deepEqual(hub.regions, [
    { name: "서울", count: 2 },
    { name: "전국", count: 1 },
  ]);
  assert.deepEqual(hub.categories, [{ name: "주거", count: 2 }, { name: "기타복지", count: 1 }]);
  assert.ok(hub.targets.some((t) => t.name === "청년" && t.count === 1));
  assert.ok(hub.targets.some((t) => t.name === "어르신" && t.count === 1));
  assert.equal(hub.all[hub.all.length - 1].slug, "c"); // 상시는 뒤
  assert.equal(hub.all[0].dday, "D-2");
});

test("targetBucketOf — 제목·대상에서 대상 묶음 하나", () => {
  assert.equal(openHub.targetBucketOf({ name: "청년 창업 지원" }), "청년"); // 앞 묶음이 이긴다
  assert.equal(openHub.targetBucketOf({ name: "소상공인 정책자금" }), "소상공인·자영업");
  assert.equal(openHub.targetBucketOf({ name: "정책자금 안내", target: "장애인" }), "장애인");
  assert.equal(openHub.targetBucketOf({ name: "아무 지원" }), null);
});
