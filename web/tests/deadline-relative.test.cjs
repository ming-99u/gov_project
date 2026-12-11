// 상대 기한 — 마감일이 정해지지 않은(상시) 제도는 "출산일로부터 1년 이내" 처럼 조건을 그대로 보여 준다.
// (node tests/deadline-relative.test.cjs)
//
// 지키려는 것 (2026-12-11 점검)
//  1) 정읍시 100세 장수축하 물품("100세가 되는 날부터 1년 이내")·거창군 출산축하금("출산일로부터 1년 이내")처럼
//     상단 '신청 기간 = 상시 신청 가능' 과 '한눈에 보기 · 언제 = …1년 이내' 가 한 화면에서 모순되지 않는다.
//  2) 상대 기한이 없으면 예전처럼 '상시 신청 가능' 이다 — 모든 상시 글에 조건을 만들어 붙이지 않는다.
//  3) 마감일(종료일)이 정해진 글은 그 날짜를 그대로 쓴다 — 상대 기한이 있어도 덮지 않는다.
//  4) "1년 이상 거주" 같은 자격 조건은 기한으로 읽지 않는다.
const test = require("node:test");
const assert = require("node:assert/strict");
const { lib } = require("./_load-ts.cjs");

const deadline = lib("deadline");

const NOW = new Date("2026-12-11T00:00:00Z"); // KST 2026-12-11 09:00

test("relativeDeadlineText — 상대 기한 문장만 골라 낸다", () => {
  assert.equal(deadline.relativeDeadlineText("100세가 되는 날부터 1년 이내"), "100세가 되는 날부터 1년 이내");
  assert.equal(deadline.relativeDeadlineText("출산일로부터 1년 이내"), "출산일로부터 1년 이내");
  assert.equal(deadline.relativeDeadlineText("화재 진화일부터 60일 이내"), "화재 진화일부터 60일 이내");
  assert.equal(deadline.relativeDeadlineText("사망일로부터 1년 안에"), "사망일로부터 1년 안에");

  // 기한이 아닌 문장은 null — 자격 조건(거주 기간)·비율·금액
  assert.equal(deadline.relativeDeadlineText("정읍에 1년 이상 주소를 둔 어르신"), null);
  assert.equal(deadline.relativeDeadlineText("상시 신청"), null);
  assert.equal(deadline.relativeDeadlineText(""), null);
  assert.equal(deadline.relativeDeadlineText(null), null);

  // 원문이 길면 카드·요약 칸에 맞게 자른다 (원문에 없는 말은 붙이지 않는다)
  const long =
    "아이 출생일부터 1년 이내(2024년 이후 출생아는 2년, 그 밖에 입양·사망 등 사정이 있으면 주소지 시·군·구청 담당 부서에 먼저 문의)";
  const cut = deadline.relativeDeadlineText(long);
  assert.ok(cut.length <= 60);
  assert.ok(cut.startsWith("아이 출생일부터 1년 이내"));
  assert.ok(cut.endsWith("…"));
});

test("deadlineDisplay — 상대 기한이 있으면 '상시 신청 가능' 대신 그 조건", () => {
  const d = deadline.deadlineDisplay("상시", null, NOW, "100세가 되는 날부터 1년 이내");
  assert.deepEqual(d, { text: "100세가 되는 날부터 1년 이내", days: null, dday: "상시 접수", closed: false });

  const birth = deadline.deadlineDisplay("상시", null, NOW, "출산일로부터 1년 이내");
  assert.equal(birth.text, "출산일로부터 1년 이내");
  assert.equal(birth.closed, false);
});

test("deadlineDisplay — 상대 기한이 없으면 예전 그대로 상시", () => {
  assert.deepEqual(deadline.deadlineDisplay("상시", null, NOW), {
    text: "상시 신청 가능",
    days: null,
    dday: "상시",
    closed: false,
  });
  // 가공의 '언제' 가 '상시 신청' 이거나 자격 조건이면 기한으로 만들지 않는다
  assert.equal(deadline.deadlineDisplay("상시", null, NOW, "상시 신청").text, "상시 신청 가능");
  assert.equal(deadline.deadlineDisplay("상시", null, NOW, "전입 후 1년 이상 거주").text, "상시 신청 가능");
  // 마감일 칸이 비어 있어도 마찬가지
  assert.equal(deadline.deadlineDisplay("", null, NOW).text, "상시 신청 가능");
});

test("deadlineDisplay — 종료일이 정해진 글은 상대 기한이 있어도 날짜를 쓴다", () => {
  const d = deadline.deadlineDisplay("2026-12-01 ~ 2026-12-20", null, NOW, "출산일로부터 1년 이내");
  assert.equal(d.days, 9);
  assert.equal(d.text, "12월 1일 ~ 12월 20일");
  assert.equal(d.dday, "D-9");
});

test("deadlineDisplay — 원문 마감 문구가 이미 상대 기한이면 그대로 보여 준다", () => {
  const d = deadline.deadlineDisplay("출산일로부터 1년 이내", null, NOW);
  assert.equal(d.text, "출산일로부터 1년 이내");
  assert.equal(d.days, null);
});
