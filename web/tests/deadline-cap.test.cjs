// 마감일 상한 — 내년 말(2027-12-31)을 넘는 날짜는 마감으로 쓰지 않는다 (2026-12-10 점검)
// (node tests/deadline-cap.test.cjs)
//
// 지키려는 것
//  1) DB 종료일이 2038·2046 년이어도 화면·JSON-LD 는 '기간 확인' — 없는 마감을 만들지 않는다
//  2) 부산 청년 월세처럼 종료일(2038-12-31)과 마감 문구("공고 시 별도 안내")가 어긋난 글도 마감을 지어내지 않는다
//  3) 정상 마감(올해·내년)은 그대로 D-day 로 보인다 — 방어가 정상 값을 막지 않는다
const assert = require("node:assert/strict");
const test = require("node:test");
const { lib } = require("./_load-ts.cjs");

const deadline = lib("deadline");

// 2026-12-10 12:00 KST — 이 날 기준 상한은 2027-12-31
const NOW = new Date("2026-12-10T03:00:00Z");

test("deadlineCap — 내년 말이 상한", () => {
  assert.equal(deadline.deadlineCap(NOW), "2027-12-31");
  assert.equal(deadline.isPlausibleDeadlineEnd("2027-12-31", NOW), true);
  assert.equal(deadline.isPlausibleDeadlineEnd("2028-01-01", NOW), false);
  assert.equal(deadline.isPlausibleDeadlineEnd("2038-12-31", NOW), false);
  assert.equal(deadline.isPlausibleDeadlineEnd(null, NOW), false);
});

test("deadlineEnd — 상한을 넘는 종료일은 null (DB 값 그대로 믿지 않는다)", () => {
  assert.equal(deadline.deadlineEnd("2038-12-31", "공고 시 별도 안내", NOW), null);
  assert.equal(deadline.deadlineEnd("2026-01-01 ~ 2046-12-31", null, NOW), null);
  assert.equal(deadline.deadlineEnd("2026-12-30", "2026-01-01 ~ 2026-12-30", NOW), "2026-12-30");
});

test("deadlineDisplay — 2038·2046 년은 '기간 확인'으로", () => {
  const sanhoo = deadline.deadlineDisplay("공고 시 별도 안내", "2038-12-31", NOW);
  assert.deepEqual(sanhoo, { text: "기간 확인", days: null, dday: "기간 확인", closed: false });

  const ssangdung = deadline.deadlineDisplay("2026-01-01 ~ 2046-12-31", null, NOW);
  assert.deepEqual(ssangdung, { text: "기간 확인", days: null, dday: "기간 확인", closed: false });
});

test("deadlineDisplay — 정상 마감·상시는 그대로", () => {
  assert.deepEqual(deadline.deadlineDisplay("2026-12-30", "2026-12-30", NOW), {
    text: "12월 30일까지",
    days: 20,
    dday: "D-20",
    closed: false,
  });
  assert.deepEqual(deadline.deadlineDisplay("상시", null, NOW), { text: "상시 신청 가능", days: null, dday: "상시", closed: false });
  // 내년 말까지는 마감으로 본다 (먼 마감은 연·월로 적는 것은 dDayLabel 몫)
  assert.equal(deadline.deadlineDisplay("2027-12-31", "2027-12-31", NOW).days > 120, true);
});

test("isPastEnd — 상한을 넘는 종료일은 '지나지 않았다'로 본다 (목록에서 빼지 않는다)", () => {
  assert.equal(deadline.isPastEnd("2038-12-31", "공고 시 별도 안내", NOW), false);
  assert.equal(deadline.isPastEnd("2026-12-09", null, NOW), true);
});

test("hasImplausibleDeadlineEnd — 어느 칸에 있든 상한을 넘으면 참", () => {
  assert.equal(deadline.hasImplausibleDeadlineEnd("2038-12-31", null, NOW), true);
  assert.equal(deadline.hasImplausibleDeadlineEnd(null, "2020-01-01 ~ 2046-12-31", NOW), true);
  assert.equal(deadline.hasImplausibleDeadlineEnd("2026-12-30", "2026-12-30", NOW), false);
  assert.equal(deadline.hasImplausibleDeadlineEnd(null, "상시", NOW), false);
});
