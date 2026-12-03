// lib/median-threshold.ts 의 staleMedianAmounts — 원문 금액이 옛 기준일 때 안내를 띄우는 판정
// node tests/median-stale.test.cjs
//
// 2026-12-04 실제 문제: 세종시 청년 구직활동비 target 에 원문 그대로 `1인 기준 3,342,668원`(2024년 150%)을
// 적었는데, 상세 페이지 환산표는 2026년 고시(1인 150% = 3,846,357원)를 보여 줘 한 화면에 두 숫자가 어긋났다.
const assert = require("node:assert/strict");
const { lib } = require("./_load-ts.cjs");

const median = lib("median-threshold");

// 2026년 고시 1~6인 (web/lib/median-income.ts 와 같은 값)
const BASES = [2_564_238, 4_199_292, 5_359_036, 6_494_738, 7_556_719, 8_555_952];

// 2024년 기준 1인 중위소득 150% — 실제로 어긋났던 숫자
const stale = median.staleMedianAmounts(["만 19~34세, 1인 기준 3,342,668원 (기준중위소득 150% 이하)"], BASES);
assert.equal(stale.length, 1, "옛 기준 금액은 잡아야 한다");
assert.equal(stale[0].percent, 150);
assert.equal(stale[0].amount, 3_342_668);
assert.equal(stale[0].expected, Math.floor((BASES[0] * 150) / 100), "표의 1인 금액을 알려 줘야 한다");

// 지금 고시와 같은 금액이면 잡지 않는다 (1원 차이는 반올림·버림 차이)
const now = Math.floor((BASES[1] * 120) / 100);
assert.deepEqual(median.staleMedianAmounts([`2인 가구 기준중위소득 120% 이하 (${now.toLocaleString("ko-KR")}원)`], BASES), []);
assert.deepEqual(median.staleMedianAmounts([`2인 120% = ${(now + 1).toLocaleString("ko-KR")}원`], BASES), []);

// 비율이 없으면 아무것도 하지 않는다
assert.deepEqual(median.staleMedianAmounts(["월 50만 원을 지원해요"], BASES), []);
assert.deepEqual(median.staleMedianAmounts([null, undefined], BASES), []);
// 기준표가 비면(DB·규칙 로드 실패) 판정하지 않는다 — 틀린 안내보다 없는 게 낫다
assert.deepEqual(median.staleMedianAmounts(["중위소득 150% 3,342,668원"], []), []);

// 지원금(100만 원 미만)은 소득 기준이 아니므로 건드리지 않는다
assert.deepEqual(median.staleMedianAmounts(["중위소득 150% 이하이면 50만 원 지원"], BASES), []);

// HTML 이 섞여 있어도 태그를 지우고 본다 (본문 HTML 에서 뽑은 문장)
const html = median.staleMedianAmounts(["<p>기준중위소득 <strong>150%</strong> 이하 (3,342,668원)</p>"], BASES);
assert.equal(html.length, 1, "태그를 지우고 봐야 한다");

console.log("median stale amount checks passed");
