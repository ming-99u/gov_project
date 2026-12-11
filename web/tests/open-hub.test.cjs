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
  // 지역 칁은 많은 순이 아니라 지도 순서(전국 → 서울·경기…) — 같은 지역이 두 칁으로 나뉘지 않게 모은다
  assert.deepEqual(hub.regions, [
    { name: "전국", count: 1 },
    { name: "서울", count: 2 },
  ]);
  assert.deepEqual(hub.categories, [{ name: "주거", count: 2 }, { name: "기타복지", count: 1 }]);
  assert.ok(hub.targets.some((t) => t.name === "청년" && t.count === 1));
  assert.ok(hub.targets.some((t) => t.name === "어르신" && t.count === 1));
  assert.equal(hub.all[hub.all.length - 1].slug, "c"); // 상시는 뒤
  assert.equal(hub.all[0].dday, "D-2");
});

// 2026-12-07 점검 — /open 에 "제주 4"·"제주도 4"가 나란히 뜨고 /region/제주도 링크가 404 였다
test("buildOpenHub — 지역 표기가 달라도 URL 키 하나로 모은다", () => {
  const rows = [
    { slug: "j1", name: "제주 청년", region: "제주", application_end: "2027-03-01" },
    { slug: "j2", name: "제주 어르신", region: "제주도", application_end: "2027-04-01" },
    { slug: "j3", name: "제주 양육", region: "제주특별자치도", application_end: "2027-05-01" },
    { slug: "s1", name: "서울 청년", region: "서울특별시", application_end: "2027-06-01" },
    { slug: "x1", name: "이상한 표기", region: "수도권", application_end: "2027-07-01" },
  ];
  const hub = openHub.buildOpenHub(rows, NOW);
  assert.deepEqual(hub.regions, [
    { name: "서울", count: 1 },
    { name: "제주", count: 3 },
  ]); // 정규화되지 않는 "수도권" 은 404 링크가 되므로 세지 않는다
  assert.equal(openHub.regionKeyOf("제주도"), "제주");
  assert.equal(openHub.regionKeyOf("전국"), "전국");
  assert.equal(openHub.regionKeyOf(""), "전국");
  assert.equal(openHub.regionKeyOf("수도권"), null);
});

// 2026-12-07 — 마감임박순 30건만 보여 주면 마감이 먼 새 공고가 첫 화면에 안 보였다
test("buildOpenHub — 이번 주 새로 올라온 지원을 따로 모은다", () => {
  const rows = [
    { slug: "new-today", name: "오늘 올라온 지원", region: "서울", application_end: "2027-12-31", created_at: "2026-12-03T01:00:00Z" },
    { slug: "new-week", name: "이번 주 지원", region: "부산", application_end: "2027-12-31", application_start: "2026-12-01" },
    { slug: "old", name: "오래된 지원", region: "대구", application_end: "2027-06-30", created_at: "2026-10-01T01:00:00Z" },
    { slug: "closed-new", name: "마감된 새 글", region: "광주", application_end: "2026-12-01", created_at: "2026-12-03T01:00:00Z" },
  ];
  const hub = openHub.buildOpenHub(rows, NOW);
  assert.deepEqual(hub.fresh.map((i) => i.slug), ["new-today", "new-week"]); // 마감된 글은 새 소식에도 넣지 않는다
  assert.equal(hub.freshTotal, 2);
  assert.equal(hub.freshToday, 1); // KST 12/03 에 올라온 글
});

// 2026-12-07 — /open 에 D-389·D-7329 가 그대로 나왔다. 4개월보다 먼 마감은 끝나는 달로
// 2026-12-10 — 내년 말(2027-12-31)을 넘는 마감(2046)은 마감으로 쓰지 않고 "기간 확인"으로
test("buildOpenHub — 먼 마감은 D-n 대신 연·월로, 내년 말을 넘으면 기간 확인", () => {
  const hub = openHub.buildOpenHub(
    [
      { slug: "long", name: "김포시 백일해", region: "경기", application_end: "2027-12-31" },
      { slug: "very-long", name: "광주시 쌍둥이 교통비", region: "경기", application_end: "2046-12-31" },
      { slug: "soon", name: "이번 주 마감", region: "서울", application_end: "2026-12-05" },
    ],
    NOW,
  );
  assert.equal(hub.all.find((i) => i.slug === "long").dday, "2027년 12월까지");
  assert.equal(hub.all.find((i) => i.slug === "very-long").dday, "기간 확인");
  assert.equal(hub.all.find((i) => i.slug === "very-long").days, null);
  assert.equal(hub.all.find((i) => i.slug === "soon").dday, "D-2");
});

// 2026-12-11 점검 — 홈 타일 "새로 올라온 지원 235건" 과 /open "최근 7일 11건" 이 같은 이름에 다른 숫자였다.
// /open 이 마감일(종료일)이 있는 글만 세었기 때문 — 상시가 대부분인 복지모아에서는 대부분의 새 글이 빠졌다.
test("buildOpenHub — 마감일 없는(상시) 새 글도 '새로 올라온 지원' 에 센다", () => {
  const rows = [
    { slug: "always-new", name: "상시 새 제도", region: "전국", application_end: null, deadline: "상시", created_at: "2026-12-02T01:00:00Z" },
    { slug: "period-new", name: "기간 있는 새 공고", region: "서울", application_end: "2026-12-20", created_at: "2026-12-02T01:00:00Z" },
    { slug: "old", name: "오래된 지원", region: "대구", application_end: null, deadline: "상시", created_at: "2026-10-01T01:00:00Z" },
  ];
  const hub = openHub.buildOpenHub(rows, NOW);
  assert.equal(hub.freshTotal, 2);
  assert.deepEqual(hub.fresh.map((i) => i.slug).sort(), ["always-new", "period-new"]);
  // 상시 묶음도 그대로 — 새 소식에 들었다고 마감 종류가 바뀌지 않는다
  assert.equal(hub.always, 2);
  // 홈·/latest(lib/db.ts)와 같은 기준 함수를 쓴다
  const cutoff = openHub.freshCutoff(NOW);
  assert.equal(openHub.freshAtOf({ created_at: "2026-12-02T01:00:00Z" }, cutoff), Date.parse("2026-12-02"));
  assert.equal(openHub.freshAtOf({ application_start: "2026-12-01" }, cutoff), Date.parse("2026-12-01"));
  assert.equal(openHub.freshAtOf({ created_at: "2026-10-01" }, cutoff), null);
});

test("targetBucketOf — 제목·대상에서 대상 묶음 하나", () => {
  assert.equal(openHub.targetBucketOf({ name: "청년 창업 지원" }), "청년"); // 앞 묶음이 이긴다
  assert.equal(openHub.targetBucketOf({ name: "소상공인 정책자금" }), "소상공인·자영업");
  assert.equal(openHub.targetBucketOf({ name: "정책자금 안내", target: "장애인" }), "장애인");
  assert.equal(openHub.targetBucketOf({ name: "아무 지원" }), null);
});

// 2026-12-09 — "상시 491건" 하나로 묶여 기간제 공고가 묻히고, 매년 접수 사업까지 상시로 세어졌다
test("deadlineKindOf — 기간·상시·연례·확인 필요를 나눈다", () => {
  assert.equal(openHub.deadlineKindOf({ deadline: "2026-12-11 ~ 2026-12-20" }, 17), "period");
  assert.equal(openHub.deadlineKindOf({ deadline: "상시" }, null), "always");
  assert.equal(openHub.deadlineKindOf({ deadline: "상시(매월 20일 지급)" }, null), "always"); // 계속 열려 있다
  assert.equal(openHub.deadlineKindOf({ deadline: "매년 3~4월(공고접수)" }, null), "annual");
  assert.equal(openHub.deadlineKindOf({ deadline: "상·하반기 모집(모집기간 별도 공고)" }, null), "annual");
  assert.equal(openHub.deadlineKindOf({ deadline: "3월/9월" }, null), "annual");
  assert.equal(openHub.deadlineKindOf({ deadline: "접수기관 별 상이" }, null), "unknown");
  assert.equal(openHub.deadlineKindOf({ deadline: "" }, null), "unknown");
});

test("buildOpenHub — 기간 있는 공고를 따로 모으고 연례·확인 필요를 상시와 구분해 센다", () => {
  const rows = [
    { slug: "soon", name: "이번 주 마감", region: "서울", application_end: "2026-12-05" },
    { slug: "later", name: "연말 마감", region: "서울", application_end: "2026-12-31" },
    { slug: "always", name: "상시 제도", region: "전국", deadline: "상시" },
    { slug: "annual", name: "매년 3~4월 접수", region: "경기", deadline: "매년 3~4월(공고접수)" },
    { slug: "unknown", name: "접수기관 별 상이", region: "부산", deadline: "접수기관 별 상이" },
  ];
  const hub = openHub.buildOpenHub(rows, NOW);
  assert.equal(hub.total, 5);
  assert.deepEqual(hub.period.map((i) => i.slug), ["soon", "later"]); // 마감임박순
  assert.deepEqual(hub.alwaysItems.map((i) => i.slug), ["always"]);
  assert.deepEqual(hub.annualItems.map((i) => i.slug), ["annual"]);
  assert.equal(hub.always, 1);
  assert.equal(hub.annual, 1);
  assert.equal(hub.unknown, 1);
  assert.equal(hub.closingSoon.length, 1);
});
