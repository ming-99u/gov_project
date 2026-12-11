// 구조화 데이터 날짜 — 시간대가 붙은 완전한 ISO 8601 만 내보낸다 (2026-12-11 서치콘솔 datetime 경고)
// (node tests/schema-dates.test.cjs)
//
// 지키려는 것
//  1) 날짜만 넘겨도("2026-12-11", "2026.12.11") 시각·시간대가 붙는다 — dateModified 가 날짜만 나가던 경고
//  2) DB timestamptz 의 마이크로초 6자리(…37.468526+00:00)는 밀리초 3자리까지만 — 'datetime 값이 잘못됨' 경고
//  3) Z·+0900 표기도 시간대를 명시한 모양(+00:00·+09:00)으로 바뀐다
//  4) 읽을 수 없는 값·달력에 없는 날은 undefined (틀린 날짜를 내보내지 않는다)
//  5) 화면 페이지가 datePublished·dateModified 를 직접(문자열 그대로) 넣는 코드가 다시 생기지 않는다
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const { lib } = require("./_load-ts.cjs");

const { isoDateTime, isIsoDateTime } = lib("schema-dates");

test("isoDateTime — 날짜만 있으면 그날 0시 한국 시간", () => {
  assert.equal(isoDateTime("2026-12-11"), "2026-12-11T00:00:00+09:00");
  assert.equal(isoDateTime("2026.12.11"), "2026-12-11T00:00:00+09:00");
  assert.equal(isoDateTime("2026/12/11"), "2026-12-11T00:00:00+09:00");
  assert.equal(isoDateTime(" 2026-12-11 "), "2026-12-11T00:00:00+09:00");
});

test("isoDateTime — 마이크로초 6자리는 밀리초 3자리까지만", () => {
  assert.equal(isoDateTime("2026-12-10T21:31:37.468526+00:00"), "2026-12-10T21:31:37.468+00:00");
  assert.equal(isoDateTime("2026-12-10T21:31:37.468+00:00"), "2026-12-10T21:31:37.468+00:00");
  assert.equal(isoDateTime("2026-12-10T21:31:37.4+00:00"), "2026-12-10T21:31:37.400+00:00");
  // 소수점이 없으면 붙이지 않는다
  assert.equal(isoDateTime("2026-12-10T21:31:37+09:00"), "2026-12-10T21:31:37+09:00");
});

test("isoDateTime — 시간대는 반드시 명시 (Z · 콜론 없는 표기 · 없는 경우)", () => {
  assert.equal(isoDateTime("2026-12-10T21:31:37Z"), "2026-12-10T21:31:37+00:00");
  assert.equal(isoDateTime("2026-12-10T21:31:37z"), "2026-12-10T21:31:37+00:00");
  assert.equal(isoDateTime("2026-12-10T21:31:37+0900"), "2026-12-10T21:31:37+09:00");
  assert.equal(isoDateTime("2026-12-10T21:31:37-0500"), "2026-12-10T21:31:37-05:00");
  // 시간대 없는 값은 사이트 기준(KST)으로 읽는다
  assert.equal(isoDateTime("2026-12-10T21:31:37"), "2026-12-10T21:31:37+09:00");
  assert.equal(isoDateTime("2026-12-10 21:31:37"), "2026-12-10T21:31:37+09:00");
  assert.equal(isoDateTime("2026-12-10 21:31"), "2026-12-10T21:31:00+09:00");
});

test("isoDateTime — 읽을 수 없거나 달력에 없는 값은 undefined", () => {
  for (const v of [undefined, null, "", "  ", "상시", "2026-13-01", "2026-02-30", "2026-12-10T25:00:00+09:00", "2026-12", "12/10/2026"]) {
    assert.equal(isoDateTime(v), undefined, `${String(v)} → undefined`);
  }
});

test("isoDateTime — 결과는 모두 isIsoDateTime 통과", () => {
  for (const v of ["2026-12-11", "2026-12-10T21:31:37.468526+00:00", "2026-11-18T09:00Z", "2026-12-10 21:31"]) {
    const out = isoDateTime(v);
    assert.ok(isIsoDateTime(out), `${v} → ${out}`);
  }
  assert.equal(isIsoDateTime("2026-12-11"), false);
  assert.equal(isIsoDateTime("2026-12-10T21:31:37.468526+00:00"), false);
  assert.equal(isIsoDateTime(undefined), false);
});

// 화면 코드가 날짜를 그대로 넣으면 경고가 되돌아온다 — 구조화 데이터의 날짜 자리는 isoDateTime 을 거친다.
test("구조화 데이터의 datePublished·dateModified 는 isoDateTime 을 거친다", () => {
  const roots = ["app", "components"].map((dir) => path.join(__dirname, "..", dir));
  const offenders = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!/\.(ts|tsx)$/.test(entry.name)) continue;
      const text = fs.readFileSync(full, "utf8");
      // isoDateTime 결과를 담은 변수(published·modified 등)도 통과시킨다
      const wrapped = new Set();
      const assigns = [...text.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*([^;\n]+)/g)].map((m) => [m[1], m[2]]);
      for (const [name, expr] of assigns) if (expr.includes("isoDateTime(")) wrapped.add(name);
      // 그 변수를 다시 담은 변수(published → modified 같은 한 단계)도 통과시킨다
      for (let pass = 0; pass < 3; pass++) {
        for (const [name, expr] of assigns) {
          if (wrapped.has(name)) continue;
          if ([...wrapped].some((w) => new RegExp(`\\b${w}\\b`).test(expr))) wrapped.add(name);
        }
      }
      for (const line of text.split("\n")) {
        const m = line.match(/\b(datePublished|dateModified)\s*:\s*([^,]+)/);
        if (!m) continue;
        const value = m[2].trim();
        if (value.includes("isoDateTime(")) continue;
        const ident = value.match(/^([A-Za-z_$][\w$]*)/);
        if (ident && wrapped.has(ident[1])) continue;
        offenders.push(`${path.relative(path.join(__dirname, ".."), full)}: ${line.trim()}`);
      }
    }
  };
  roots.forEach(walk);
  assert.deepEqual(offenders, [], `구조화 데이터 날짜를 isoDateTime 없이 넣은 곳:\n${offenders.join("\n")}`);
});
