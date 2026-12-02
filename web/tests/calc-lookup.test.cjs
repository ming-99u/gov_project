// lib/calc-lookup.ts — 계산기 기준표(서버가 그리는 표)가 9개 계산기 모두 있고, 계산기와 같은 규칙을 쓰는지
// node tests/calc-lookup.test.cjs
const assert = require("node:assert/strict");
const { lib } = require("./_load-ts.cjs");

const rules = lib("calc-rules");
const lookup = lib("calc-lookup");

const SLUGS = ["apartment", "basic-pension", "earned-income", "health-insurance", "jeonse-loan", "parental-leave", "severance", "unemployment", "welfare"];

for (const slug of SLUGS) {
  const one = slug === "apartment" ? {} : rules.mergeCalcRule(slug, {});
  const table = lookup.buildCalcLookup(slug, one);
  assert.ok(table, `${slug}: 기준표가 없다`);
  assert.ok(table.heading.length > 4, `${slug}: 제목이 없다`);
  assert.ok(table.intro.length > 10, `${slug}: 설명이 없다`);
  assert.ok(table.tables.length > 0, `${slug}: 표가 없다`);
  for (const t of table.tables) {
    assert.ok(t.title && t.head.length > 0 && t.rows.length > 0, `${slug}/${t.title}: 표 머리·행이 비었다`);
    for (const row of t.rows) {
      assert.equal(row.length, t.head.length, `${slug}/${t.title}: 행 길이와 머리 길이가 다르다 — ${row.join(" | ")}`);
      for (const cell of row) {
        assert.equal(typeof cell, "string");
        assert.ok(!/undefined|NaN|Infinity|null/.test(cell), `${slug}/${t.title}: 값이 깨졌다 — ${cell}`);
      }
    }
  }
}

// ── 계산기와 같은 값인지 (규칙을 넘기면 표가 따라온다) ───────────
const welfareRules = rules.mergeCalcRule("welfare", {});
const welfare = lookup.buildCalcLookup("welfare", welfareRules);
const welfareTable = welfare.tables[0];
assert.equal(welfareTable.head[0], "가구원수");
const three = welfareTable.rows.find((r) => r[0] === "3인");
assert.ok(three, "3인 행이 있어야 한다");
assert.ok(three[1].includes(welfareRules.baseMonthlyIncome[3].toLocaleString("ko-KR")), "3인 기준 중위소득이 규칙 값과 같아야 한다");

// DB(calc_rule) 값이 바뀌면 표도 바뀐다
const bumped = rules.mergeCalcRule("unemployment", { dailyUpper: 70_000 });
const up = lookup.buildCalcLookup("unemployment", bumped);
assert.ok(
  up.tables.flatMap((t) => t.rows).some((r) => r.join(" ").includes("70,000원")),
  "덮어쓴 상한이 표에 반영돼야 한다"
);

// 비율 표기 — 60%·100% 의 0 이 깎이지 않아야 한다 (예전에 "6%"·"1%" 로 나왔다)
const pctCells = lookup
  .buildCalcLookup("unemployment", rules.mergeCalcRule("unemployment", {}))
  .tables.flatMap((t) => t.rows)
  .flat();
assert.ok(pctCells.includes("평균임금의 60%"), "지급률이 60% 로 나와야 한다");
assert.ok(pctCells.includes("최저임금의 80% × 1일 소정근로시간"), "하한이 80% 로 나와야 한다");
const leaveRows = lookup
  .buildCalcLookup("parental-leave", rules.mergeCalcRule("parental-leave", {}))
  .tables.flatMap((t) => t.rows);
assert.ok(leaveRows.some((r) => r[1] === "통상임금의 100%"), "육아휴직 지급률 100%");
assert.ok(leaveRows.some((r) => r[1] === "통상임금의 80%"), "육아휴직 7개월~ 80%");

// 수급일수 표는 규칙의 행 수와 같다
const base = lookup.buildCalcLookup("unemployment", rules.mergeCalcRule("unemployment", {}));
assert.equal(base.tables[0].rows.length, rules.DEFAULT_CALC_RULES.unemployment.benefitDays.length);

// 청약 가점은 규칙 없이도 배점표가 나온다
const apt = lookup.buildCalcLookup("apartment", {});
assert.match(apt.tables[0].rows[0][1], /무주택|2점/);
assert.equal(apt.tables[0].rows[0][2], "32점");

// 없는 slug 는 null (계산기가 아니면 표를 그리지 않는다)
assert.equal(lookup.buildCalcLookup("nope", {}), null);

console.log("calc-lookup tests passed");
