// lib/calc-rules.ts — DB(calc_rule) 덮어쓰기 병합과 실제 계산 결과 변화 검증
// node tests/calc-config.test.cjs
const assert = require("node:assert/strict");
const r = require("./_load-ts.cjs").lib("calc-rules");

// ── 기본값 ──────────────────────────────────────────────────
assert.deepEqual(r.CALC_RULE_SLUGS.slice().sort(), [
  "basic-pension",
  "earned-income",
  "health-insurance",
  "jeonse-loan",
  "parental-leave",
  "severance",
  "unemployment",
  "welfare",
]);
assert.equal(r.DEFAULT_CALC_RULES.unemployment.minWageHourly, r.UNEMPLOYMENT.minWageHourly);
assert.equal(r.DEFAULT_CALC_RULES.unemployment.year, r.RULES_YEAR);
assert.equal(r.DEFAULT_CALC_RULES["health-insurance"].health, r.INSURANCE.health);
assert.equal(r.DEFAULT_CALC_RULES["basic-pension"].baseAmount, r.BASIC_PENSION.baseAmount);
assert.equal(r.DEFAULT_CALC_RULES.severance.year, r.RULES_YEAR);
assert.match(r.CALC_RULE_META.unemployment.title, /실업급여/);

// 시드에 그대로 실릴 수 있어야 한다 — JSON 으로 깨지는 값(Infinity·undefined)이 없어야 한다
const parsed = JSON.parse(JSON.stringify(r.DEFAULT_CALC_RULES));
assert.deepEqual(parsed, JSON.parse(JSON.stringify(r.DEFAULT_CALC_RULES)));
assert.equal(parsed["jeonse-loan"].incomeBrackets.general[3].upTo, null); // 무제한 구간은 null
assert.equal(parsed.unemployment.benefitDays[4][0], null);
assert.ok(!JSON.stringify(r.DEFAULT_CALC_RULES).includes("Infinity"), "Infinity 는 JSON 에서 null 로 깨진다 — 쓰지 않는다");

// ── 병합: 보낸 칸만 바뀐다 ───────────────────────────────────
const up = r.mergeCalcRule("unemployment", { dailyUpper: 70_000, minWageHourly: 10_500 });
assert.equal(up.dailyUpper, 70_000);
assert.equal(up.minWageHourly, 10_500);
assert.equal(up.rate, 0.6); // 안 보낸 칸은 그대로
assert.equal(up.year, r.RULES_YEAR);
// 기본값은 변하지 않는다 (참조 공유 금지)
assert.equal(r.DEFAULT_CALC_RULES.unemployment.dailyUpper, 68_100);

// ── 병합: 이상한 값은 버린다 ─────────────────────────────────
const bad = r.mergeCalcRule("unemployment", {
  dailyUpper: "70000", // 문자열
  minWageHourly: null,
  rate: 99, // 형식만 본다 — 숫자면 받아 준다(값의 옳고 그름은 사람이 확인한다)
  benefitDays: [[1, 120, 120]],
  unknownKey: 1,
});
assert.equal(bad.dailyUpper, 68_100);
assert.equal(bad.minWageHourly, 10_700);
assert.equal(bad.rate, 99);
assert.equal(bad.benefitDays.length, 5, "짧은 배열은 나머지 칸을 기본값으로 둔다");
assert.equal(bad.benefitDays[4][1], 240);
assert.equal("unknownKey" in bad, false);

const broken = r.mergeCalcRule("unemployment", "nope");
assert.equal(broken.dailyUpper, 68_100);
assert.deepEqual(r.mergeCalcRule("unemployment", null), r.DEFAULT_CALC_RULES.unemployment);
assert.deepEqual(r.mergeCalcRules({ "no-such-calc": { a: 1 } }), r.DEFAULT_CALC_RULES);

// ── 실제 계산 결과가 바뀐다 ─────────────────────────────────
// 실업급여: 2027 기본값은 하한(68,480)이 상한(68,100)보다 커서 하한액. 상한을 69,000 으로 올리면 상한에 걸려 69,000
assert.equal(r.calcUnemployment({ monthlyWage: 5_000_000, insuredYears: 12, over50: true }).dailyBenefit, 68_480);
const unemp = r.mergeCalcRule("unemployment", { dailyUpper: 69_000 });
const unempCalc = r.calcUnemployment({ monthlyWage: 5_000_000, insuredYears: 12, over50: true }, unemp);
assert.equal(unempCalc.dailyBenefit, 69_000);
assert.equal(unempCalc.days, 270);

// 수급일수 표를 바꾸면 받는 기간도 바뀐다
const days = r.mergeCalcRule("unemployment", { benefitDays: [[1, 120, 120], [3, 150, 180], [5, 180, 210], [10, 210, 240], [null, 250, 280]] });
assert.equal(r.calcUnemployment({ monthlyWage: 2_000_000, insuredYears: 15, over50: true }, days).days, 280);

// 4대 보험: 건강보험료율 8.0% → 300만 원의 근로자 부담 120,000원
assert.equal(r.calcInsurance(3_000_000).healthWorker, 107_850);
const ins = r.mergeCalcRule("health-insurance", { health: 0.08 });
assert.equal(r.calcInsurance(3_000_000, ins).healthWorker, 120_000);

// 근로장려금: 최대 지급액을 올리면 평탄 구간 지급액이 올라간다
assert.equal(r.calcEarnedIncome({ household: "single", grossPay: 5_000_000 }).amount, 1_650_000);
const earned = r.mergeCalcRule("earned-income", { maxAmount: { single: 2_000_000 } });
assert.equal(r.calcEarnedIncome({ household: "single", grossPay: 5_000_000 }, earned).amount, 2_000_000);
assert.equal(r.calcEarnedIncome({ household: "dual", grossPay: 10_000_000 }, earned).amount, 3_300_000, "안 보낸 가구유형은 그대로");

// 기초연금: 기준연금액을 올리면 수령액이 올라간다
assert.equal(r.calcBasicPension({ household: "single" }).monthlyEach, 349_700);
const pension = r.mergeCalcRule("basic-pension", { baseAmount: 400_000 });
assert.equal(r.calcBasicPension({ household: "single" }, pension).monthlyEach, 400_000);

// 전세대출: 첫 구간 기본금리를 올리면 금리·이자가 바뀐다
const jeonseDefault = r.calcJeonse({ deposit: 100_000_000, income: 10_000_000 }).results.find((x) => x.id === "general");
assert.equal(jeonseDefault.rate, 2.6); // 대출 70,000,000(70%) · 소득 1,000만 → 2.5 + 보증금 구간 0.1
const jeonse = r.mergeCalcRule("jeonse-loan", { incomeBrackets: { general: [{ upTo: 20_000_000, base: 3.0 }] } });
const jeonseUp = r.calcJeonse({ deposit: 100_000_000, income: 10_000_000 }, jeonse).results.find((x) => x.id === "general");
assert.equal(jeonseUp.rate, 3.1);
assert.ok(jeonseUp.monthlyInterest > jeonseDefault.monthlyInterest);

// 육아휴직: 첫 3개월 상한을 올리면 달별 급여가 바뀐다
assert.equal(r.calcParentalLeave(3_000_000, 1).rows[0].benefit, 2_500_000);
const leave = r.mergeCalcRule("parental-leave", { standard: [{ period: "1~3개월", rate: 1.0, upper: 3_000_000, lower: 700_000 }] });
assert.equal(r.calcParentalLeave(3_000_000, 1, false, leave).rows[0].benefit, 3_000_000);
assert.equal(r.calcParentalLeave(3_000_000, 12, false, leave).rows[3].benefit, 2_000_000, "4~6개월은 기본값");

// 한 번에 전체 병합 — DB 행 여러 개를 받은 것처럼
const all = r.mergeCalcRules({ unemployment: { dailyUpper: 69_000 }, "health-insurance": { health: 0.08 } });
assert.equal(all.unemployment.dailyUpper, 69_000);
assert.equal(all["health-insurance"].health, 0.08);
assert.equal(all["basic-pension"].baseAmount, r.BASIC_PENSION.baseAmount);

// ── 확인일: DB(calc_rule.verified_at) → 화면·llms.txt·사이트맵 (2026-12-06) ──
// 왜: 오늘 재확인해도 확인일이 코드 상수(2026-11-05)로 굳어 나가던 문제
assert.equal(r.verifiedDate("2026-12-06"), "2026-12-06");
assert.equal(r.verifiedDate("2026-12-06T06:12:00+00:00"), "2026-12-06"); // DB timestamptz
assert.equal(r.verifiedDate(""), null);
assert.equal(r.verifiedDate(null), null);
assert.equal(r.verifiedDate("어제"), null);

// DB 값이 있으면 코드 값보다 먼저다
assert.equal(r.pickVerifiedAt("2026-12-06", "unemployment"), "2026-12-06");
// DB 에 없으면 가이드 확인일 → 코드 기본값 순서
assert.equal(r.pickVerifiedAt(null, "unemployment"), r.RULES_CHECKED_AT);
assert.equal(r.pickVerifiedAt(undefined, "earned-income"), r.GROWTH_CHECKED_AT);
assert.equal(r.pickVerifiedAt("형식이상", "basic-pension", "2026-12-01"), "2026-12-01");
// 모르는 slug 도 죽지 않는다
assert.equal(r.pickVerifiedAt(null, "apartment"), r.RULES_CHECKED_AT);
assert.equal(r.latestVerifiedAt(["2026-11-05", "2026-12-06T00:00:00Z", null]), "2026-12-06");
assert.equal(r.latestVerifiedAt([]), r.RULES_CHECKED_AT);

console.log("Calculator DB override checks passed");
