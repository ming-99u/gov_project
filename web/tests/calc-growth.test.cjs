// lib/calc-rules.ts — 2026-11-18 추가 계산기(근로장려금·기초연금·전세대출) 검증
// node tests/calc-growth.test.cjs
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");
const path = require("node:path");

const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, "../lib/calc-rules.ts"), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const m = { exports: {} };
new Function("exports", "require", "module", code)(m.exports, require, m);
const r = m.exports;

// ── 근로장려금 (2025년 귀속) ────────────────────────────────
assert.equal(r.EARNED_INCOME.incomeCap.single, 22_000_000);
assert.equal(r.EARNED_INCOME.incomeCap.dual, 44_000_000);
assert.equal(r.EARNED_INCOME.maxAmount.dual, 3_300_000);

// 점증 구간: 단독 200만 원 → 200만 × 165/400
const rise = r.calcEarnedIncome({ household: "single", grossPay: 2_000_000 });
assert.equal(rise.step, "rise");
assert.equal(rise.amount, 825_000);

// 평탄 구간: 단독 500만 원 → 최대 165만 원 그대로
const flat = r.calcEarnedIncome({ household: "single", grossPay: 5_000_000 });
assert.equal(flat.step, "flat");
assert.equal(flat.amount, 1_650_000);

// 점감 구간: 단독 1,200만 원 → 165만 − 300만 × 165/1,300
const fall = r.calcEarnedIncome({ household: "single", grossPay: 12_000_000 });
assert.equal(fall.step, "fall");
assert.equal(fall.amount, 1_269_230);

// 홑벌이 1,500만 원
assert.equal(r.calcEarnedIncome({ household: "singleEarner", grossPay: 15_000_000 }).amount, 2_691_660);
// 맞벌이 3,000만 원
assert.equal(r.calcEarnedIncome({ household: "dual", grossPay: 30_000_000 }).amount, 1_711_110);

// 소득 기준을 넘으면 대상 아님
const overIncome = r.calcEarnedIncome({ household: "single", grossPay: 22_000_000 });
assert.equal(overIncome.eligible, false);
assert.equal(overIncome.reason, "income");

// 재산 2.4억 이상은 대상 아님, 1.7억 이상은 50% 감액
const overAsset = r.calcEarnedIncome({ household: "single", grossPay: 5_000_000, assets: 240_000_000 });
assert.equal(overAsset.eligible, false);
assert.equal(overAsset.reason, "asset");
const half = r.calcEarnedIncome({ household: "single", grossPay: 5_000_000, assets: 180_000_000 });
assert.equal(half.assetCut, 0.5);
assert.equal(half.amount, 825_000);

// 기한 후 신청은 95%
const late = r.calcEarnedIncome({ household: "single", grossPay: 5_000_000, late: true });
assert.equal(late.amount, 1_567_500);

// 최소 지급 규칙: 점증 구간에서 1만 5천~10만 원이면 10만 원으로 올려 준다
const tiny = r.calcEarnedIncome({ household: "single", grossPay: 150_000 });
assert.equal(tiny.step, "rise");
assert.equal(tiny.amount, 100_000); // 식 61,875원 → 10만 원
const micro = r.calcEarnedIncome({ household: "single", grossPay: 10_000 });
assert.equal(micro.amount, 0); // 1만 5천 원 미만은 0원
const none = r.calcEarnedIncome({ household: "dual", grossPay: 43_900_000 });
assert.equal(none.amount, 0); // 점감 끝자락은 0원

// ── 기초연금 (2026년) ───────────────────────────────────────
assert.equal(r.BASIC_PENSION.baseAmount, 349_700);
assert.equal(r.BASIC_PENSION.selectSingle, 2_470_000);
assert.equal(r.BASIC_PENSION.selectCouple, 3_952_000);

// 대도시 단독, 집 3억 → 재산 환산 55만 원, 전액 수급
const bp1 = r.calcBasicPension({ household: "single", generalAssets: 300_000_000 });
assert.equal(bp1.propertyRemain, 165_000_000);
assert.equal(bp1.propertyConverted, 550_000);
assert.equal(bp1.eligible, true);
assert.equal(bp1.monthlyEach, 349_700);

// 대도시 단독, 집 8억 → 소득역전방지로 253,333원
const bp2 = r.calcBasicPension({ household: "single", generalAssets: 800_000_000 });
assert.equal(bp2.assessed, 2_216_667);
assert.equal(bp2.antiInversion, true);
assert.equal(bp2.monthlyEach, 253_333);

// 부부, 집 6억 → 1인 279,760원, 합계 559,520원
const bp3 = r.calcBasicPension({ household: "couple", generalAssets: 600_000_000 });
assert.equal(bp3.monthlyEach, 279_760);
assert.equal(bp3.monthlyTotal, 559_520);

// 선정기준액 초과 → 대상 아님
assert.equal(r.calcBasicPension({ household: "single", generalAssets: 900_000_000 }).eligible, false);

// 근로소득은 116만 원 공제 후 70%만 반영
const bp4 = r.calcBasicPension({ household: "single", workIncome: 1_500_000 });
assert.equal(bp4.workAssessed, 238_000);

// 금융재산 2,000만 원 공제, 부채 차감
const bp5 = r.calcBasicPension({ household: "single", financialAssets: 30_000_000, debt: 5_000_000 });
assert.equal(bp5.propertyRemain, 5_000_000);

// 국민연금 연계감액 가능성 (기준연금액 150% = 524,550원)
assert.equal(r.calcBasicPension({ household: "single", otherIncome: 600_000, nationalPension: 600_000 }).pensionLinkRisk, true);
assert.equal(r.calcBasicPension({ household: "single", otherIncome: 400_000, nationalPension: 400_000 }).pensionLinkRisk, false);

// ── 전세대출 (2026년) ───────────────────────────────────────
// 금리표: 일반 버팀목, 소득 3,000만·보증금 2억 → 2.9%
assert.equal(r.jeonseRate("general", 30_000_000, 200_000_000), 2.9);
// 지방은 0.2%p 인하
assert.equal(r.jeonseRate("general", 30_000_000, 200_000_000, "local"), 2.7);
// 신생아 특례: 소득 4,000만·보증금 3억 → 1.9%
assert.equal(r.jeonseRate("newborn", 40_000_000, 300_000_000), 1.9);
// 신혼부부: 소득 2,000만·보증금 5,000만 → 1.9%
assert.equal(r.jeonseRate("newlywed", 20_000_000, 50_000_000), 1.9);

// 조건 없음 → 일반 버팀목만, 한도 1.2억·70%
const j1 = r.calcJeonse({ deposit: 200_000_000, income: 30_000_000 });
const j1g = j1.results.find((x) => x.id === "general");
assert.equal(j1g.eligible, true);
assert.equal(j1g.limit, 120_000_000);
assert.equal(j1g.monthlyInterest, 290_000); // 1.2억 × 2.9% ÷ 12
assert.equal(j1.best.id, "general");

// 신혼 + 출산 2년 → 신생아 특례가 가장 유리
const j2 = r.calcJeonse({ deposit: 300_000_000, income: 40_000_000, newlywed: true, newborn: true });
assert.equal(j2.results.find((x) => x.id === "general").limit, 240_000_000); // 신혼 80%
assert.equal(j2.results.find((x) => x.id === "newborn").rate, 1.9);
assert.equal(j2.best.id, "newborn");
assert.ok(j2.saving > 0);

// 청년 조건이 없으면 청년전용은 대상 아님
assert.equal(j2.results.find((x) => x.id === "youth").eligible, false);

// 보증금 상한 초과 (수도권 일반 3억)
const j3 = r.calcJeonse({ deposit: 400_000_000, income: 30_000_000 });
assert.equal(j3.results.find((x) => x.id === "general").eligible, false);

// 소득 기준 초과 (일반 5,000만)
const j4 = r.calcJeonse({ deposit: 200_000_000, income: 60_000_000 });
assert.equal(j4.results.find((x) => x.id === "general").eligible, false);

console.log("Growth calculator checks passed");
