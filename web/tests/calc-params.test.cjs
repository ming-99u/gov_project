// lib/calc-params.ts — 계산기 주소 파라미터 해석 (AI 에이전트가 넣는 링크의 기준)
// node tests/calc-params.test.cjs
const assert = require("node:assert/strict");
const p = require("./_load-ts.cjs").lib("calc-params");

const parse = (qs) => p.calcSearchParams(qs);

// ── 검색 문자열 ─────────────────────────────────────────────
assert.equal(parse("?a=1").get("a"), "1");
assert.equal(parse("a=1").get("a"), "1");
assert.equal(parse("").toString(), "");

// ── 정수 ───────────────────────────────────────────────────
assert.equal(p.paramInt(parse("?household=3"), "household", 1, 7), 3);
assert.equal(p.paramInt(parse("?household=9"), "household", 1, 7), null, "범위 밖은 버린다");
assert.equal(p.paramInt(parse("?household=abc"), "household", 1, 7), null);
assert.equal(p.paramInt(parse("?household=3.5"), "household", 1, 7), null, "정수만");
assert.equal(p.paramInt(parse(""), "household", 1, 7), null);

// ── 목록에 있는 값 ─────────────────────────────────────────
const AGES = ["youth", "middle", "senior"];
assert.equal(p.paramEnum(parse("?age=YOUTH"), "age", AGES), "youth");
assert.equal(p.paramEnum(parse("?age=old"), "age", AGES), null);

// ── 참·거짓 ────────────────────────────────────────────────
assert.equal(p.paramBool(parse("?both=1"), "both"), true);
assert.equal(p.paramBool(parse("?both=true"), "both"), true);
assert.equal(p.paramBool(parse("?both=0"), "both"), false);
assert.equal(p.paramBool(parse("?both=maybe"), "both"), null);

// ── 쉼표 목록 ──────────────────────────────────────────────
const CONDITIONS = ["noHome", "newlywed", "pregnant"];
assert.deepEqual(p.paramList(parse("?conditions=noHome,newlywed"), "conditions", CONDITIONS), ["noHome", "newlywed"]);
assert.deepEqual(p.paramList(parse("?conditions=noHome,bogus"), "conditions", CONDITIONS), ["noHome"]);
assert.deepEqual(p.paramList(parse(""), "conditions", CONDITIONS), []);

// ── 날짜 ───────────────────────────────────────────────────
assert.equal(p.paramDate(parse("?join=2020-03-01"), "join"), "2020-03-01");
assert.equal(p.paramDate(parse("?join=2020.3.1"), "join"), "2020-03-01");
assert.equal(p.paramDate(parse("?join=20200301"), "join"), "2020-03-01");
assert.equal(p.paramDate(parse("?join=2020-02-31"), "join"), null, "달력에 없는 날");
assert.equal(p.paramDate(parse("?join=내일"), "join"), null);

// ── 금액 ───────────────────────────────────────────────────
// 숫자만: 10만 원 미만은 만 원 단위, 그 이상은 원 단위
assert.equal(p.paramMoney(parse("?income=450"), "income"), 4_500_000, "brief 예시 ?income=450 = 450만 원");
assert.equal(p.paramMoney(parse("?income=4,500,000"), "income"), 4_500_000);
assert.equal(p.paramMoney(parse("?income=4500000"), "income"), 4_500_000);
assert.equal(p.paramMoney(parse("?deposit=20000"), "deposit"), 200_000_000, "보증금 20000 = 2억");
// 단위를 붙이면 그대로
assert.equal(p.paramMoney(parse("?income=450만"), "income"), 4_500_000);
assert.equal(p.paramMoney(parse("?deposit=2억"), "deposit"), 200_000_000);
assert.equal(p.paramMoney(parse("?deposit=1억2,000만"), "deposit"), 120_000_000);
assert.equal(p.paramMoney(parse("?monthly=3000000원"), "monthly"), 3_000_000);
// 작은 금액은 원 단위로 지정 (건강보험료 5만 원)
assert.equal(p.paramMoney(parse("?insurance=50000"), "insurance", "won"), 50_000);
assert.equal(p.paramMoney(parse("?insurance=5만"), "insurance", "won"), 50_000);
// 이상한 값은 버린다
assert.equal(p.paramMoney(parse("?income=abc"), "income"), null);
assert.equal(p.paramMoney(parse("?income=0"), "income"), null);
assert.equal(p.paramMoney(parse("?income=-100"), "income"), null);

// ── 입력칸 표기 ────────────────────────────────────────────
assert.equal(p.formatMoneyInput(3_000_000), "3,000,000");
assert.equal(p.formatMoneyInput(null), "");
assert.equal(p.formatMoneyInput(0), "");

console.log("calc-params tests passed");
