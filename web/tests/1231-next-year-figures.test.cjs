// /next-year 허브에 이미 고시된 2027 숫자를 싣는다 (2026-12-31 점검)
//   전: 최저임금 '확정' 뱃지인데 금액 없음, 2027 기준 중위소득(7월 고시)은 '발표 예정'으로 남음
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { lib } = require("./_load-ts.cjs");

const ny = lib("next-year-figures");
const f = ny.confirmedFigures(2027);
assert.match(f.minWage, /시급 10,700원/, "최저임금 금액");
assert.match(f.minWage, /10,320원보다 380원\(3\.68%\)/, "전년 대비");
assert.match(f.minWage, /월 2,236,300원/, "월 환산 209시간");
assert.match(f.medianIncome, /1인 가구 월 2,736,042원, 4인 가구 월 6,929,885원/, "중위소득 금액");
assert.match(f.medianIncome, /6\.7% 인상/, "중위소득 인상률");
assert.match(f.unemploymentLower, /68,480원으로/, "실업급여 하한");

// 상수가 아직 그 해로 바뀌지 않았으면 숫자를 싣지 않는다 (2028 허브는 일정만)
const later = ny.confirmedFigures(2028);
assert.deepEqual(later, { minWage: null, medianIncome: null, unemploymentLower: null });

// 화면은 숫자가 있을 때 중위소득을 '확정'으로 바꾼다
const page = fs.readFileSync(path.join(__dirname, "..", "app/next-year/page.tsx"), "utf8");
assert.match(page, /status: figures\.medianIncome \? "confirmed" : "pending"/);
assert.match(page, /figures\.minWage \?\?/);
console.log("1231-next-year-figures ok");
