// 분기·차수별 신청 일정 — 원문 세 줄 문자열을 '지금 어느 칸인지' 한 줄로 바꾼다.
// (node tests/deadline-schedule.test.cjs)
//
// 지키려는 것 (2026-12-12 점검: 경기도청년기본소득)
//  1) "(26년 1분기) 3.3. ~ 4.1. (2분기) …" 처럼 분기 이름표가 두 칸 이상이면 일정을 날짜로 나눠 읽는다.
//  2) 상세 상단 '신청 기간' 은 지금 접수 중인 칸(없으면 다음 칸·마지막 칸) 한 줄이 된다 — 마감 여부가 헤더에서 보인다.
//  3) 분기 표기가 없는 보통 기간 문구·상시 문구는 건드리지 않는다(기존 동작 그대로).
const test = require("node:test");
const assert = require("node:assert/strict");
const { lib } = require("./_load-ts.cjs");

const deadline = lib("deadline");

const QUARTERS =
  "(26년 1분기) 3.3. ~ 4.1. (2분기) 6.1. ~ 6.30. (3분기) 9.1. ~ 10.2. (4분기) 11.2. ~ 12.01.";

test("scheduleSlots — 분기 이름표와 날짜 범위를 칸별로 읽는다", () => {
  const slots = deadline.scheduleSlots(QUARTERS, new Date("2026-12-12T00:00:00Z"));
  assert.deepEqual(slots, [
    { label: "2026년 1분기", start: "2026-03-03", end: "2026-04-01" },
    { label: "2026년 2분기", start: "2026-06-01", end: "2026-06-30" },
    { label: "2026년 3분기", start: "2026-09-01", end: "2026-10-02" },
    { label: "2026년 4분기", start: "2026-11-02", end: "2026-12-01" },
  ]);
});

test("scheduleSlots — 분기 표기가 없거나 한 칸뿐이면 읽지 않는다", () => {
  const now = new Date("2026-12-12T00:00:00Z");
  assert.deepEqual(deadline.scheduleSlots("상시", now), []);
  assert.deepEqual(deadline.scheduleSlots("2026.03.01 ~ 2026.11.30", now), []);
  assert.deepEqual(deadline.scheduleSlots("2026. 3. 3. ~ 4. 1.", now), []);
  assert.deepEqual(deadline.scheduleSlots("(26년 1분기) 3.3. ~ 4.1.", now), []);
  assert.deepEqual(deadline.scheduleSlots(null, now), []);
});

test("deadlineDisplay — 분기가 모두 지났으면 '4분기 접수 마감' 한 줄", () => {
  const d = deadline.deadlineDisplay(QUARTERS, null, new Date("2026-12-12T00:00:00Z"));
  assert.deepEqual(d, {
    text: "2026년 4분기(11월 2일~12월 1일) 접수 마감",
    days: null,
    dday: "정기 접수",
    closed: false,
  });
});

test("deadlineDisplay — 접수 중인 분기가 있으면 그 칸과 D-day", () => {
  const d = deadline.deadlineDisplay(QUARTERS, null, new Date("2026-09-20T00:00:00Z"));
  assert.equal(d.text, "2026년 3분기(9월 1일~10월 2일) 접수 중");
  assert.equal(d.days, 12);
  assert.equal(d.dday, "D-12");
  assert.equal(d.closed, false);
});

test("deadlineDisplay — 아직 시작 전이면 다음 칸을 '접수 예정' 으로", () => {
  const d = deadline.deadlineDisplay(QUARTERS, null, new Date("2026-01-05T00:00:00Z"));
  assert.equal(d.text, "2026년 1분기(3월 3일~4월 1일) 접수 예정");
  assert.equal(d.days, null);
  assert.equal(d.dday, "접수 예정");
});

test("deadlineDisplay — 분기 표기가 없으면 예전 그대로 (원문 문자열·상시)", () => {
  const now = new Date("2026-12-12T00:00:00Z");
  // 4자리 연도가 있는 보통 기간 문구는 지금처럼 날짜로 바뀐다
  assert.equal(deadline.deadlineDisplay("2026-10-02 ~ 2026-11-20", null, now).text, "10월 2일 ~ 11월 20일");
  // 날짜를 못 읽는 문구는 원문 그대로
  assert.equal(deadline.deadlineDisplay("연초 공고", null, now).text, "연초 공고");
  // 상시
  assert.deepEqual(deadline.deadlineDisplay("상시", null, now), {
    text: "상시 신청 가능",
    days: null,
    dday: "상시",
    closed: false,
  });
});
