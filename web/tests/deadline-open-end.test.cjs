// 마감 문구가 '열려 있는' 공고 — 시작일을 마감으로 읽지 않는다 (2026-12-15 점검)
// (node tests/deadline-open-end.test.cjs)
//
// 지키려는 것
//  1) "2026-01-02 ~ 예산 소진 시까지" · "2026-01-19 ~ 예산 소진 시" 는 마감이 없다 — 지금도 접수 중인 글
//  2) "2026-01-02부터" · "2026-01-02 ~" 처럼 날짜 하나 + 구간 표시도 시작일뿐이다
//  3) 진짜 마감일은 그대로 — "2026-12-31 마감", "2026-12-31 (예산 소진 시 조기 마감)", 범위 문구
//  4) 12-15 에 '마감됨'이 되어 목록·검색·사이트맵에서 빠졌던 두 글(서대문구 아빠 육아휴직장려금·동작구 보일러)이
//     isPastEnd=false 로 남는다
const assert = require("node:assert/strict");
const test = require("node:test");
const { lib } = require("./_load-ts.cjs");

const deadline = lib("deadline");

// 2026-12-15 12:00 KST — 이 날 기준 상한은 2027-12-31
const NOW = new Date("2026-12-15T03:00:00Z");

test("deadlineEnd — 예산 소진 시(까지)는 마감이 없다", () => {
  assert.equal(deadline.deadlineEnd("2026-01-02 ~ 예산 소진 시까지", null, NOW), null);
  assert.equal(deadline.deadlineEnd(null, "2026-01-19 ~ 예산 소진 시", NOW), null);
  assert.equal(deadline.deadlineEnd("2026-01-02 ~ 예산 소진시까지", null, NOW), null);
  assert.equal(deadline.deadlineEnd(null, "2026. 1. 2. ~ 예산 소진 시까지", NOW), null);
});

test("deadlineEnd — 날짜 하나 + 구간 표시는 시작일이다", () => {
  assert.equal(deadline.deadlineEnd(null, "2026-01-02부터", NOW), null);
  assert.equal(deadline.deadlineEnd(null, "2026-01-02 ~", NOW), null);
  assert.equal(deadline.deadlineEnd(null, "2026-01-02 ~ 상시 모집", NOW), null);
  assert.equal(deadline.deadlineEnd(null, "2026-01-02부터 예산 소진 시까지", NOW), null);
});

test("deadlineEnd — 진짜 마감일은 그대로 쓴다", () => {
  assert.equal(deadline.deadlineEnd(null, "2026-12-31 마감", NOW), "2026-12-31");
  assert.equal(deadline.deadlineEnd(null, "2026-12-31 (예산 소진 시 조기 마감)", NOW), "2026-12-31");
  assert.equal(deadline.deadlineEnd(null, "2026-01-02 ~ 2026-12-31 (예산 소진 시 조기마감)", NOW), "2026-12-31");
  assert.equal(deadline.deadlineEnd(null, "2026-11-02 ~ 2026-11-22", NOW), "2026-11-22");
  assert.equal(deadline.deadlineEnd("2026-12-30", "2026-01-01 ~ 2026-12-30", NOW), "2026-12-30");
  // 오늘 마감은 마감이다
  assert.equal(deadline.deadlineEnd(null, "2026-12-15", NOW), "2026-12-15");
});

test("isPastEnd — 열린 종료 문구는 '지나지 않았다' (목록·검색·사이트맵에서 빼지 않는다)", () => {
  // 12-15 실제 두 글
  assert.equal(deadline.isPastEnd("2026-01-02 ~ 예산 소진 시까지", null, NOW), false);
  assert.equal(deadline.isPastEnd(null, "2026-01-19 ~ 예산 소진 시", NOW), false);
  assert.equal(deadline.isPastEnd(null, "2026-01-02부터", NOW), false);
  // 진짜 지난 마감·오늘 마감
  assert.equal(deadline.isPastEnd(null, "2026-12-01 ~ 2026-12-14", NOW), true);
  assert.equal(deadline.isPastEnd("2026-12-15", null, NOW), false);
});

test("deadlineDisplay — 시작일만 있는 글은 '마감됨'이 아니라 조건을 보여 준다", () => {
  assert.deepEqual(deadline.deadlineDisplay("2026-01-02 ~ 예산 소진 시까지", null, NOW), {
    text: "예산 소진 시까지",
    days: null,
    dday: "상시",
    closed: false,
  });
  assert.deepEqual(deadline.deadlineDisplay("2026-01-19 ~ 예산 소진 시", null, NOW), {
    text: "예산 소진 시",
    days: null,
    dday: "상시",
    closed: false,
  });
  assert.equal(deadline.deadlineDisplay("2026-01-02부터", null, NOW).closed, false);
});

// 2026-12-23 점검 — 창원시 전세보증금반환보증(마감일 "2026.02.02.(월) ~ 예산 소진 시까지")의 괄호 요일 `(월)`
// 때문에 시작일을 마감으로 읽어 '마감됨'이 되고 목록·사이트맵·통계·llms 에서 통째로 빠졌다.
// 날짜~열린 종료 사이에 괄호 요일·요일 표기와 날짜 꼬리 점은 구간 표시로 본다.
test("deadlineEnd — 요일이 붙은 '시작일 ~ 예산 소진 시까지' 도 시작일이다 (2026-12-23 창원시)", () => {
  assert.equal(deadline.deadlineEnd(null, "2026.02.02.(월) ~ 예산 소진 시까지", NOW), null);
  assert.equal(deadline.deadlineEnd("2026.02.02.(월) ~ 예산 소진 시까지", null, NOW), null);
  assert.equal(deadline.deadlineEnd(null, "2026.02.02. ~ 예산 소진 시까지", NOW), null);
  assert.equal(deadline.deadlineEnd(null, "2026.01.02.(금) ~ 예산 소진 시까지", NOW), null);
  assert.equal(deadline.deadlineEnd(null, "2026.01.02.(월요일) ~ 예산 소진 시", NOW), null);
  assert.equal(deadline.deadlineEnd(null, "2026.01.02. 월요일 ~ 예산 소진 시까지", NOW), null);
  assert.equal(deadline.isPastEnd(null, "2026.02.02.(월) ~ 예산 소진 시까지", NOW), false);
  assert.deepEqual(deadline.deadlineDisplay("2026.02.02.(월) ~ 예산 소진 시까지", null, NOW), {
    text: "예산 소진 시까지",
    days: null,
    dday: "상시",
    closed: false,
  });
  // 진짜 마감일은 요일이 붙어도 그대로 마감이다
  assert.equal(deadline.deadlineEnd(null, "2026.12.31.(목) 18:00까지", NOW), "2026-12-31");
  assert.equal(deadline.deadlineEnd(null, "2026.02.02.(월) 마감", NOW), "2026-02-02");
  assert.equal(deadline.deadlineEnd(null, "2026.12.01.(화) ~ 2026.12.14.(월)", NOW), "2026-12-14");
});
