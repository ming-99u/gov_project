// lib/calc-rules.ts — 2026 법정 수치·계산식 확인 (node tests/calc-rules.test.cjs)
const assert = require('node:assert/strict');
const r = require('./_load-ts.cjs').lib('calc-rules');

// 실업급여: 하한 = 10,320 × 80% × 8 = 66,048, 상한 68,100
assert.equal(r.unemploymentLower(8), 66_048);
assert.equal(r.unemploymentLower(4), 33_024);
assert.ok(r.unemploymentLower(8) < r.UNEMPLOYMENT.dailyUpper, '하한이 상한을 넘으면 안 됨');
const low = r.calcUnemployment({ monthlyWage: 2_000_000, insuredYears: 2, over50: false });
assert.equal(low.dailyBenefit, 66_048); assert.equal(low.days, 150); assert.ok(low.isLower);
const high = r.calcUnemployment({ monthlyWage: 5_000_000, insuredYears: 12, over50: true });
assert.equal(high.dailyBenefit, 68_100); assert.equal(high.days, 270); assert.ok(high.isUpper);
assert.equal(r.benefitDays(0.5, false), 120);
assert.equal(r.benefitDays(3, false), 180); // 3년 이상 5년 미만

// 육아휴직
const leave = r.calcParentalLeave(3_000_000, 12);
assert.deepEqual(leave.rows.map((x) => x.benefit).slice(0, 7), [2_500_000, 2_500_000, 2_500_000, 2_000_000, 2_000_000, 2_000_000, 1_600_000]);
assert.equal(leave.total, 2_500_000 * 3 + 2_000_000 * 3 + 1_600_000 * 6);
assert.equal(r.calcParentalLeave(500_000, 1).rows[0].benefit, 700_000); // 하한
const both = r.calcParentalLeave(5_000_000, 8, true);
assert.deepEqual(both.rows.map((x) => x.benefit), [2_000_000, 2_500_000, 3_000_000, 3_500_000, 4_000_000, 4_500_000, 1_600_000, 1_600_000]);

// 4대 보험 (월 300만 원)
const ins = r.calcInsurance(3_000_000);
assert.equal(ins.healthWorker, 107_850); // 3,000,000 × 7.19% = 215,700 → 절반
assert.equal(ins.ltWorker, 14_170);      // 215,700 × 13.14% = 28,342 → 28,340 → 14,170
assert.equal(ins.employWorker, 27_000);
assert.equal(ins.pensionWorker, 142_500); // 4.75%
assert.equal(r.calcInsurance(10_000_000).pensionBase, 6_590_000); // 상한

// 퇴직소득세: 퇴직금 1억, 10년 → 근속공제 1,500만, 환산 1억200만, 환산공제 6,260만, 과표 3,940만
assert.equal(r.serviceYearsDeduction(10), 15_000_000);
assert.equal(r.serviceYearsDeduction(4.2), 5_000_000); // 1년 미만 올림
assert.equal(r.convertedPayDeduction(102_000_000), 62_600_000);
const t = r.calcSeveranceTax(100_000_000, 10);
assert.equal(t.incomeTax, 3_875_000);
assert.equal(t.tax, 3_875_000 + 387_500);
assert.equal(r.basicIncomeTax(14_000_000), 840_000);
assert.equal(r.basicIncomeTax(50_000_000), 6_240_000);
console.log('Calculator rule checks passed');
// 소정근로시간 4시간 이하는 4시간, 8시간 초과는 8시간으로 (F2)
assert.equal(r.unemploymentLower(3), r.unemploymentLower(4));
assert.equal(r.unemploymentLower(10), r.unemploymentLower(8));
assert.equal(r.unemploymentLower(6), 49_536); // 10,320 × 0.8 × 6
console.log('Unemployment hours checks passed');

// 복지 자격 진단 — 기준 중위소득·급여 선정기준·건강보험료 역산
assert.equal(r.DEFAULT_CALC_RULES.welfare.baseMonthlyIncome[4], 6_494_738);
assert.equal(r.welfareBaseIncome(r.DEFAULT_CALC_RULES.welfare, 4), 6_494_738);
assert.equal(r.welfareBaseIncome(r.DEFAULT_CALC_RULES.welfare, 8), 9_515_150 + 959_198); // 8인 이상은 7인 + 증가분
// DB(calc_rule)가 새 해 표로 덮어쓰면 계산도 그 표를 따라야 한다
const nextYear = r.mergeCalcRule('welfare', { year: 2027, baseMonthlyIncome: { 4: 7_000_000 }, householdIncrement: 1_000_000 });
assert.equal(r.welfareBaseIncome(nextYear, 4), 7_000_000);
assert.equal(nextYear.baseMonthlyIncome[1], 2_564_238); // 보내지 않은 칸은 기본값 유지
assert.equal(nextYear.year, 2027);
// 모양이 틀린 값은 버린다 (계산이 깨지지 않게)
const badWelfare = r.mergeCalcRule('welfare', { baseMonthlyIncome: 'x', healthInsuranceWorkerRate: '3.5' });
assert.equal(badWelfare.healthInsuranceWorkerRate, 0.03595);
assert.equal(badWelfare.baseMonthlyIncome[3], 5_359_036);
console.log('Welfare rule checks passed');
