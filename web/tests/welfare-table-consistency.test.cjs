// lib/calc-guides.ts ↔ lib/calc-lookup.ts — 같은 중위소득 표가 한 화면에 두 번 나와도 값이 같아야 한다
// node tests/welfare-table-consistency.test.cjs
//
// 2026-12-02 실제 라이브(/calculator/welfare)에서 해설 표는 2인 의료급여 1,679,716원(버림),
// 기준표는 1,679,717원(반올림)으로 1원씩 달랐다. 계산기 페이지 하나에 같은 표가 두 번 나오므로
// 이용자는 어느 쪽이 맞는지 알 수 없다. 두 표가 같은 반올림을 쓰는지 여기서 잡는다.
const assert = require("node:assert/strict");
const { lib } = require("./_load-ts.cjs");

const rules = lib("calc-rules");
const lookup = lib("calc-lookup");
const guides = lib("calc-guides");

const welfareRules = rules.mergeCalcRule("welfare", {});
const lookupTable = lookup.buildCalcLookup("welfare", welfareRules).tables[0];
const guide = guides.calcGuide("welfare");

assert.ok(guide.table, "해설에 표가 있어야 한다");
assert.ok(lookupTable, "기준표가 있어야 한다");

// 화면에 보이는 금액만 비교한다 — 해설은 "1,679,717원", 기준표는 "1,679,717 (40%)" 형태
const amounts = (cell) => (String(cell).match(/[\d,]+원/g) || []).map((s) => s.replace("원", ""));
const gap = [];

for (const guideRow of guide.table.rows) {
  const size = guideRow[0];
  const lookupRow = lookupTable.rows.find((r) => r[0] === size);
  assert.ok(lookupRow, `${size}: 기준표에 같은 행이 있어야 한다`);

  // 첫 열은 가구원수, 나머지는 같은 순서(중위소득 100%·생계·의료·주거·교육)
  for (let i = 1; i < guideRow.length; i += 1) {
    const a = amounts(guideRow[i])[0];
    const b = amounts(lookupRow[i])[0];
    assert.ok(a && b, `${size} ${i}번째 칸이 비었다: ${guideRow[i]} / ${lookupRow[i]}`);
    if (a !== b) gap.push(`${size} ${i}번째 칸: 해설 ${a} vs 기준표 ${b}`);
  }
}

assert.equal(gap.length, 0, `같은 표의 금액이 다르다 — 반올림 규칙을 맞춘다\n${gap.join("\n")}`);

// 값 자체도 2027년 기준 중위소득과 맞는지 (반올림 기준) — 2인 의료급여 40% = 4,480,645 × 0.4
const twoMed = guide.table.rows.find((r) => r[0] === "2인")[3];
assert.ok(twoMed.includes("1,792,258"), `2인 의료급여(40%)는 1,792,258원이어야 한다: ${twoMed}`);

console.log("welfare table consistency checks passed");
