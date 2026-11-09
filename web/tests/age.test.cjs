// 나이 판정 — 한국 복지사업은 만 나이와 연 나이가 섞여 있다 (docs/pii-encryption.md).
// 예전엔 (올해 − 출생연도) 를 만 나이인 양 써서 경계에서 틀렸다. 그걸 막는 검사.
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');

const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/age.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const mod = { exports: {} };
new Function('exports', 'require', 'module', code)(mod.exports, require, mod);
const { koreanAge, yearAge, ageVerdict, birthYearToDate } = mod.exports;

const TODAY = new Date(2026, 10, 9); // 2026-11-09 (월은 0부터)

// ── 만 나이 — 생일 경과를 반영한다 ──────────────────────────
assert.equal(koreanAge('1991-12-25', TODAY), 34, '생일 전이면 올해−출생연도 − 1');
assert.equal(koreanAge('1991-11-09', TODAY), 35, '생일 당일이면 한 살 먹은 것');
assert.equal(koreanAge('1991-11-10', TODAY), 34, '생일 하루 전이면 아직');
assert.equal(koreanAge('1991-01-01', TODAY), 35, '생일이 지났으면 올해−출생연도');

// 연 나이는 생일과 무관
assert.equal(yearAge('1991-12-25', TODAY), 35);
assert.equal(yearAge('1991-01-01', TODAY), 35);

// ── 예전 버그가 재현되지 않는지 ─────────────────────────────
// 1991년생 12월 생일, 청년(만 19~34) 사업: 예전엔 35로 봐서 빠졌다
assert.equal(ageVerdict('1991-12-25', 19, 34, TODAY), 'pass', '만 34세이므로 충족이어야 한다 (예전엔 빠졌다)');

// 2007년생 12월 생일, 만 19세 이상 사업: 만으로는 18세
// → 만 나이로는 미달이지만 연 나이(19)로는 들어가므로 '확인 필요'
assert.equal(ageVerdict('2007-12-25', 19, 34, TODAY), 'unknown', '공고가 출생연도 기준일 수 있어 확인 필요');

// ── 3단 판정 ──────────────────────────────────────────────
// 만 나이가 범위 안 → pass
assert.equal(ageVerdict('2000-01-01', 19, 34, TODAY), 'pass'); // 만 26
// 둘 다 한참 밖 → fail
assert.equal(ageVerdict('1960-01-01', 19, 34, TODAY), 'fail'); // 만 66
assert.equal(ageVerdict('2020-01-01', 19, 34, TODAY), 'fail'); // 만 6
// 상한 경계 — 만 35, 연 35 둘 다 초과
assert.equal(ageVerdict('1991-01-01', 19, 34, TODAY), 'fail', '만 35세면 둘 다 벗어난다');
// 하한 — 만 18·연 18 둘 다 미달이면 fail
assert.equal(ageVerdict('2008-01-01', 19, 34, TODAY), 'fail', '만 18·연 18 은 둘 다 벗어난다');

// 범위가 한쪽만
assert.equal(ageVerdict('1950-01-01', 65, null, TODAY), 'pass', '기초연금 만 65세 이상');
assert.equal(ageVerdict('1980-01-01', 65, null, TODAY), 'fail', '만 46세는 미해당');
assert.equal(ageVerdict('2020-01-01', null, 8, TODAY), 'pass', '아동수당 만 8세 미만');

// 범위가 아예 없으면 따질 게 없다
assert.equal(ageVerdict('1991-12-25', null, null, TODAY), 'pass');
assert.equal(ageVerdict(null, null, null, TODAY), 'pass');

// ── 생년월일을 모르면 '미해당' 이 아니라 '확인 필요' ──────────
assert.equal(ageVerdict(null, 19, 34, TODAY), 'unknown', '모르는 걸 미해당으로 처리하면 안 된다');
assert.equal(ageVerdict('', 19, 34, TODAY), 'unknown');

// ── 형식이 아닌 입력 ───────────────────────────────────────
for (const bad of [null, undefined, '', '1991', '1991-13-01', '1991-02-30', '91-01-01', 'abc', '1800-01-01']) {
  assert.equal(koreanAge(bad, TODAY), null, `나이를 만들면 안 된다: ${bad}`);
  assert.equal(yearAge(bad, TODAY), null);
}
assert.equal(koreanAge('1991-02-28', TODAY), 35, '실재하는 날짜는 통과');

// ── 기존 행 이행 — 12월 31일로 둔다 ────────────────────────
assert.equal(birthYearToDate(1991), '1991-12-31');
assert.equal(birthYearToDate(null), null);
assert.equal(birthYearToDate(0), null);

// 12월 31일로 가정하면 (만, 연) 이 그 출생연도로 가능한 두 나이를 정확히 덮는다.
// 1991년생은 오늘 기준 만 34세 또는 35세인데:
const migrated = birthYearToDate(1991);
assert.equal(koreanAge(migrated, TODAY), 34, '낮은 쪽');
assert.equal(yearAge(migrated, TODAY), 35, '높은 쪽');

// 그래서 상한이 있는 사업에서 받을 수 있는 사람을 안 빠뜨린다 —
// 1월 1일로 뒀다면 만·연 둘 다 35가 되어 fail 이었다
assert.equal(ageVerdict(migrated, 19, 34, TODAY), 'pass', '만 34세일 수 있으므로 걸러내면 안 된다');
assert.equal(ageVerdict('1991-01-01', 19, 34, TODAY), 'fail', '(비교) 1월 1일 가정이었다면 빠졌다');

// 하한이 있는 사업도 연 나이 보정으로 구제된다
assert.equal(ageVerdict(birthYearToDate(1961), 65, null, TODAY), 'unknown', '만 64·연 65 는 확인 필요');

console.log('Age verdict checks passed');
