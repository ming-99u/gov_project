// lib/calc-rules.ts — 2027 법정 수치·계산식 확인 (node tests/calc-rules.test.cjs)
const assert = require('node:assert/strict');
const r = require('./_load-ts.cjs').lib('calc-rules');

// 실업급여 2027: 하한 = 10,700 × 80% × 8 = 68,480. 상한은 시행령 개정 전이라 68,100 —
// 하한이 상한보다 커서 전일제(8시간)는 누구나 하한액 68,480원 (고용보험법 제46조②: 상한 뒤 하한)
assert.equal(r.UNEMPLOYMENT.minWageHourly, 10_700);
assert.equal(r.unemploymentLower(8), 68_480);
assert.equal(r.unemploymentLower(4), 34_240);
assert.ok(r.unemploymentLower(8) > r.UNEMPLOYMENT.dailyUpper, '2027년은 하한이 상한(68,100)을 넘는다');
const low = r.calcUnemployment({ monthlyWage: 2_000_000, insuredYears: 2, over50: false });
assert.equal(low.dailyBenefit, 68_480); assert.equal(low.days, 150); assert.ok(low.isLower);
const high = r.calcUnemployment({ monthlyWage: 5_000_000, insuredYears: 12, over50: true });
assert.equal(high.dailyBenefit, 68_480, '하한이 상한보다 크면 고임금자도 하한액'); assert.equal(high.days, 270);
assert.ok(high.isLower); assert.ok(!high.isUpper); assert.ok(high.lowerOverUpper);
// 단시간(4시간)은 하한 34,240원 — 평균임금이 높으면 상한 68,100원이 걸린다
const partHigh = r.calcUnemployment({ monthlyWage: 5_000_000, insuredYears: 3, over50: false, dailyHours: 4 });
assert.equal(partHigh.dailyBenefit, 68_100); assert.ok(partHigh.isUpper); assert.ok(!partHigh.isLower); assert.ok(!partHigh.lowerOverUpper);
const partLow = r.calcUnemployment({ monthlyWage: 1_000_000, insuredYears: 1, over50: false, dailyHours: 4 });
assert.equal(partLow.dailyBenefit, 34_240); assert.ok(partLow.isLower);
// 상한이 하한보다 큰 해(DB 로 상한을 올린 경우)에는 예전처럼 상한이 걸린다
const raised = r.calcUnemployment({ monthlyWage: 5_000_000, insuredYears: 12, over50: true }, { ...r.DEFAULT_CALC_RULES.unemployment, dailyUpper: 70_000 });
assert.equal(raised.dailyBenefit, 70_000); assert.ok(raised.isUpper); assert.ok(!raised.isLower);
assert.equal(r.benefitDays(0.5, false), 120);
assert.equal(r.benefitDays(3, false), 180); // 3년 이상 5년 미만

// 육아휴직
const leave = r.calcParentalLeave(3_000_000, 12);
assert.deepEqual(leave.rows.map((x) => x.benefit).slice(0, 7), [2_500_000, 2_500_000, 2_500_000, 2_000_000, 2_000_000, 2_000_000, 1_600_000]);
assert.equal(leave.total, 2_500_000 * 3 + 2_000_000 * 3 + 1_600_000 * 6);
assert.equal(r.calcParentalLeave(500_000, 1).rows[0].benefit, 700_000); // 하한
const both = r.calcParentalLeave(5_000_000, 8, true);
assert.deepEqual(both.rows.map((x) => x.benefit), [2_000_000, 2_500_000, 3_000_000, 3_500_000, 4_000_000, 4_500_000, 1_600_000, 1_600_000]);

// 4대 보험 2027 (월 300만 원) — 건강 7.19% 동결, 장기요양 건강보험료의 13.90%, 국민연금 10%
const ins = r.calcInsurance(3_000_000);
assert.equal(ins.healthWorker, 107_850); // 3,000,000 × 7.19% = 215,700 → 절반
assert.equal(ins.ltWorker, 14_990);      // 215,700 × 13.90% = 29,982 → 29,980 → 14,990
assert.equal(ins.employWorker, 27_000);  // 0.9% (2.0% 인상안은 확정 전)
assert.equal(ins.pensionWorker, 150_000); // 5%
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
assert.equal(r.unemploymentLower(6), 51_360); // 10,700 × 0.8 × 6
console.log('Unemployment hours checks passed');

// 복지 자격 진단 — 기준 중위소득·급여 선정기준·건강보험료 역산
assert.equal(r.DEFAULT_CALC_RULES.welfare.year, 2027);
assert.equal(r.DEFAULT_CALC_RULES.welfare.baseMonthlyIncome[4], 6_929_885);
assert.equal(r.welfareBaseIncome(r.DEFAULT_CALC_RULES.welfare, 4), 6_929_885);
assert.equal(r.welfareBaseIncome(r.DEFAULT_CALC_RULES.welfare, 8), 10_152_665 + 1_023_464); // 8인 이상은 7인 + 증가분
assert.equal(r.DEFAULT_CALC_RULES.welfare.longTermCareRate, 0.139);
// DB(calc_rule)가 새 해 표로 덮어쓰면 계산도 그 표를 따라야 한다
const nextYear = r.mergeCalcRule('welfare', { year: 2028, baseMonthlyIncome: { 4: 7_000_000 }, householdIncrement: 1_000_000 });
assert.equal(r.welfareBaseIncome(nextYear, 4), 7_000_000);
assert.equal(nextYear.baseMonthlyIncome[1], 2_736_042); // 보내지 않은 칸은 기본값 유지
assert.equal(nextYear.year, 2028);
// 모양이 틀린 값은 버린다 (계산이 깨지지 않게)
const badWelfare = r.mergeCalcRule('welfare', { baseMonthlyIncome: 'x', healthInsuranceWorkerRate: '3.5' });
assert.equal(badWelfare.healthInsuranceWorkerRate, 0.03595);
assert.equal(badWelfare.baseMonthlyIncome[3], 5_718_091);
console.log('Welfare rule checks passed');

// 지난 해 DB 행(year 가 코드보다 작음)은 무시한다 — 운영 DB 의 2026 값이 2027 코드 값을 덮지 않게 (2026-12-20)
assert.equal(r.isStaleCalcPayload('unemployment', { year: 2026, minWageHourly: 10_320 }), true);
assert.equal(r.mergeCalcRule('unemployment', { year: 2026, minWageHourly: 10_320, dailyUpper: 68_100 }).minWageHourly, 10_700);
assert.equal(r.mergeCalcRule('welfare', { year: 2026, baseMonthlyIncome: { 4: 6_494_738 } }).baseMonthlyIncome[4], 6_929_885);
assert.equal(r.mergeCalcRule('health-insurance', { year: 2026, pension: 0.095 }).pension, 0.1);
// 같은 해·새 해 행이나 year 가 없는 행은 예전처럼 덮어쓴다
assert.equal(r.isStaleCalcPayload('unemployment', { year: 2027, dailyUpper: 70_000 }), false);
assert.equal(r.mergeCalcRule('unemployment', { year: 2027, dailyUpper: 70_000 }).dailyUpper, 70_000);
assert.equal(r.mergeCalcRule('unemployment', { dailyUpper: 70_000 }).dailyUpper, 70_000);
assert.equal(r.isStaleCalcPayload('earned-income', { year: 2020 }), false); // year 칸이 없는 규칙
const merged = r.mergeCalcRules({ unemployment: { year: 2026, minWageHourly: 10_320 }, severance: { year: 2026 } });
assert.equal(merged.unemployment.minWageHourly, 10_700);
assert.equal(merged.severance.year, 2027);
console.log('Stale DB payload checks passed');
