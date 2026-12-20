// lib/amount-line.ts — 계산기 결과 아래 지원사업 카드의 '지원 내용' 한 줄 (node tests/amount-line.test.cjs)
// 2026-12-20: '다 ' 를 모두 문장 끝으로 봐서 "매달 부금을 낼 때마다 …" 가 "때마다" 에서 끊겼다.
const assert = require("node:assert/strict");
const { amountLine } = require("./_load-ts.cjs").lib("amount-line");

// 낱말 안의 '다'(때마다·바다·다달이)는 문장 끝이 아니다
assert.equal(amountLine("매달 부금을 낼 때마다 월 3만 원 지원"), "매달 부금을 낼 때마다 월 3만 원 지원");
assert.equal(amountLine("매달 부금을 낼 때마다 월 3만 원을 장려금으로 지원합니다. 최대 12개월까지 받아요."), "매달 부금을 낼 때마다 월 3만 원을 장려금으로 지원합니다.");
// 마침표 뒤에서 자르되, 소수점(1.5배)은 문장 끝이 아니다
assert.equal(amountLine("기본 금액의 1.5배를 지원해요. 신청은 상시"), "기본 금액의 1.5배를 지원해요.");
// '…니다' 로 끝나고 마침표가 없어도 문장 끝
assert.equal(amountLine("월 20만 원을 지원합니다 신청은 주민센터"), "월 20만 원을 지원합니다");
// 60자를 넘으면 … 로 끊긴 게 보인다
const long = "가".repeat(80);
const out = amountLine(long);
assert.equal(out.length, 60);
assert.ok(out.endsWith("…"));
// 빈 값
assert.equal(amountLine(null), "");
assert.equal(amountLine("  "), "");
// 마크다운 굵게는 평문으로
assert.equal(amountLine("**월 30만 원** 지원"), "월 30만 원 지원");
console.log("amount line checks passed");
