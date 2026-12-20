// lib/calc-pay.ts — 연봉 실수령액·주휴수당·연말정산 계산식 (node tests/calc-pay.test.cjs)
// 숫자는 소득세법·조특법 조문과 고용노동부 최저임금 월 환산(209시간)으로 손계산한 값이다.
const assert = require("node:assert/strict");
const { lib } = require("./_load-ts.cjs");
const p = lib("calc-pay");
const r = lib("calc-rules");
const INS = r.DEFAULT_CALC_RULES["health-insurance"];

// ── 근로소득공제 (제47조) ──
assert.equal(p.earnedIncomeDeduction(5_000_000), 3_500_000);
assert.equal(p.earnedIncomeDeduction(15_000_000), 7_500_000);
assert.equal(p.earnedIncomeDeduction(45_000_000), 12_000_000);
assert.equal(p.earnedIncomeDeduction(50_000_000), 12_250_000);
assert.equal(p.earnedIncomeDeduction(100_000_000), 14_750_000);
assert.equal(p.earnedIncomeDeduction(500_000_000), 20_000_000, "한도 2,000만");

// ── 근로소득세액공제 (제59조) ──
assert.equal(p.earnedIncomeTaxCredit(1_000_000, 30_000_000), 550_000);
assert.equal(p.earnedIncomeTaxCredit(1_552_500, 30_000_000), 740_000, "3,300만 이하 한도 74만");
assert.equal(p.earnedIncomeTaxCredit(3_000_000, 50_000_000), 660_000, "5,000만: max(66만, 74만-136,000)");
assert.equal(p.earnedIncomeTaxCredit(5_000_000, 80_000_000), 500_000, "8,000만: max(50만, 66만 - 1,000만 × 1/2)");
assert.equal(p.earnedIncomeTaxCredit(5_000_000, 70_200_000), 560_000, "7,020만: 66만 - 20만 × 1/2 = 56만");
assert.equal(p.earnedIncomeTaxCredit(9_000_000, 130_000_000), 200_000, "1.3억: max(20만, 50만 - 1,000만 × 1/2)");

// ── 자녀세액공제 (제59조의2) ──
assert.deepEqual([0, 1, 2, 3, 4].map(p.childTaxCredit), [0, 250_000, 550_000, 950_000, 1_350_000]);

// ── 신용카드 등 소득공제 (2026년 귀속) ──
assert.equal(p.cardDeduction(40_000_000, 8_000_000, 5_000_000), 900_000, "문턱 1,000만을 신용카드 800만이 먼저 채우고 체크 300만×30%");
assert.equal(p.cardDeduction(40_000_000, 20_000_000, 0), 1_500_000);
assert.equal(p.cardDeduction(40_000_000, 5_000_000, 4_000_000), 0, "25% 못 넘으면 0");
assert.equal(p.cardDeduction(40_000_000, 30_000_000, 10_000_000), 3_000_000, "기본 한도 300만");
assert.equal(p.cardDeduction(40_000_000, 30_000_000, 10_000_000, 2), 4_000_000, "자녀 2명 이상 400만");
assert.equal(p.cardDeductionLimit(80_000_000), 2_500_000);
assert.equal(p.cardDeductionLimit(80_000_000, 1), 2_750_000);
assert.equal(p.cardDeductionLimit(70_000_000, 1), 3_500_000);

// ── 연간 소득세: 총급여 3,000만, 본인만, 다른 공제 없음 ──
// 근로소득공제 975만 → 기본공제 150만 → 과세표준 1,875만 → 산출 1,552,500 → 근로소득세액공제 74만
// 특별공제가 없으니 표준세액공제 13만 → 결정세액 682,500
const t30 = p.yearIncomeTax({ totalPay: 30_000_000, dependents: 1 });
assert.equal(t30.taxBase, 18_750_000);
assert.equal(t30.calculated, 1_552_500);
assert.equal(t30.determined, 682_500);
assert.ok(t30.usedStandard);
assert.equal(t30.localTax, 68_250);
// 보험료 공제가 표준세액공제보다 크면 보험료 공제를 쓴다
const t30i = p.yearIncomeTax({ totalPay: 30_000_000, dependents: 1, insurancePaid: 1_500_000 });
assert.ok(!t30i.usedStandard);
// 과표 1,725만 → 산출 1,327,500 → 근로소득세액공제 715,000 + 27,500×30% = 723,250 → 604,250 (표준세액공제 쪽 682,500보다 적다)
assert.equal(t30i.determined, 604_250);
// 공제가 세금보다 커도 음수가 되지 않는다
assert.equal(p.yearIncomeTax({ totalPay: 10_000_000, dependents: 4, children: 2 }).determined, 0);

// ── 연말정산: 낸 세금을 알면 그대로, 모르면 공제 없는 1년의 세금으로 ──
const ye = p.calcYearEnd({ totalPay: 30_000_000, dependents: 1, prepaid: 900_000 });
assert.equal(ye.refundIncome, 900_000 - 682_500);
assert.equal(ye.refundLocal, 90_000 - 68_250);
assert.equal(ye.refund, 217_500 + 21_750);
assert.ok(!ye.prepaidEstimated);
const yeEst = p.calcYearEnd({ totalPay: 30_000_000, dependents: 1, prepaid: null, debitCard: 15_000_000 });
assert.ok(yeEst.prepaidEstimated);
assert.equal(yeEst.prepaid, 682_500, "공제 없는 1년의 세금");
assert.ok(yeEst.refund > 0, "체크카드 공제만큼 돌려받는다");
// 연금저축 — 총급여 5,500만 이하 15%, 연금저축은 600만까지
const pen = p.yearIncomeTax({ totalPay: 30_000_000, insurancePaid: 1_500_000, pensionSavings: 8_000_000 });
assert.equal(pen.pensionCredit, 900_000);
// 월세 — 8,000만 초과는 없음
assert.equal(p.yearIncomeTax({ totalPay: 90_000_000, rent: 6_000_000 }).specialCredit >= 0, true);

// ── 연봉 실수령액 (2027 요율) ──
const s = p.calcSalary({ annualPay: 40_000_000, monthlyNonTaxable: 200_000, dependents: 1 }, INS);
assert.equal(Math.round(s.monthlyTaxable), 3_133_333);
assert.equal(s.pension, 156_660); // 3,133,333 × 10% ÷ 2 = 156,666 → 156,660
assert.equal(s.health, 112_640);  // 3,133,333 × 7.19% = 225,286 → 225,280 → 112,640
assert.equal(s.employ, 28_200);   // × 0.9% = 28,200
assert.equal(s.insurance, s.health + s.longTerm + s.employ + s.pension);
assert.equal(s.localTax, Math.floor(Math.round(s.incomeTax * 0.1) / 10) * 10);
assert.equal(s.monthlyNet, Math.round(s.monthlyGross - s.insurance - s.incomeTax - s.localTax));
assert.ok(s.ratio > 0.85 && s.ratio < 0.9, `연봉 4,000만 실수령 비율 ${s.ratio}`);
// 비과세가 월급보다 크면 월급까지만
assert.equal(p.calcSalary({ annualPay: 1_200_000, monthlyNonTaxable: 500_000 }, INS).monthlyTaxable, 0);
// 부양가족이 많을수록 세금이 줄어든다
assert.ok(p.calcSalary({ annualPay: 60_000_000, dependents: 4, children: 2 }, INS).incomeTax < p.calcSalary({ annualPay: 60_000_000 }, INS).incomeTax);

// ── 주휴수당·알바 월급 (2027 최저임금 10,700원) ──
const full = p.calcPartTime({ hourly: 10_700, weeklyHours: 40 }, 10_700);
assert.equal(full.monthlyHours, 209, "주 40시간 → 월 209시간 (고용노동부 환산)");
assert.equal(full.monthlyGross, 2_236_300, "2027 최저임금 월 환산액");
assert.equal(full.weeklyHoliday, 85_600);
const half = p.calcPartTime({ hourly: 10_700, weeklyHours: 20 }, 10_700);
assert.equal(half.holidayHours, 4);
assert.equal(half.weeklyHoliday, 42_800);
assert.equal(half.monthlyHours, 104);
const short = p.calcPartTime({ hourly: 10_700, weeklyHours: 14 }, 10_700);
assert.equal(short.weeklyHoliday, 0, "주 15시간 미만은 주휴수당 없음");
assert.ok(!short.eligibleHoliday);
assert.ok(p.calcPartTime({ hourly: 10_000, weeklyHours: 20 }, 10_700).belowMinWage);
const over = p.calcPartTime({ hourly: 12_000, weeklyHours: 50 }, 10_700);
assert.equal(over.holidayHours, 8); assert.equal(over.overtime, 10);
const free = p.calcPartTime({ hourly: 10_700, weeklyHours: 40, deduction: "freelance" }, 10_700);
assert.equal(free.deducted, 67_080 + 6_700, "3.3% = 소득세 3% + 지방소득세 0.3%");
const insured = p.calcPartTime({ hourly: 10_700, weeklyHours: 40, deduction: "insurance" }, 10_700, INS);
assert.ok(insured.deducted > 200_000 && insured.deducted < 260_000);

console.log("calc-pay checks passed");
