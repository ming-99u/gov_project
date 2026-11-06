// lib/median-threshold.ts·lib/glossary.ts — 원문 비율 환산·용어 찾기 (node tests/content-helpers.test.cjs)
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');
function load(file) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib', file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const m = { exports: {} };
  new Function('exports', 'require', 'module', code)(m.exports, (id) => (id.startsWith('./') ? load(id.slice(2) + '.ts') : require(id)), m);
  return m.exports;
}
const med = load('median-threshold.ts');
assert.deepEqual(med.extractMedianPercents('가구 기준중위소득 150% 이하', '<p>기준 중위소득 50% 이하</p>', '중위소득의 120퍼센트'), [50, 120, 150]);
assert.deepEqual(med.extractMedianPercents('소득 무관', null), []);
assert.deepEqual(med.extractMedianPercents('중위소득 5% 할인'), []); // 비율 범위 밖은 무시
const t = med.medianTable([50]);
assert.equal(t[0].amounts[0], 1282119); // 1인 2,564,238 × 50%
assert.equal(t[3].amounts[0], 3247369); // 4인
const g = load('glossary.ts');
const found = g.findTerms('본인과 배우자의 소득인정액이 기준 중위소득 50% 이하인 차상위계층').map((x) => x.slug);
assert.deepEqual(found, ['median-income', 'income-recognition', 'near-poor']);
assert.equal(g.findTerms('기초연금 수급자').length, 0, "'수급자'만으로는 기초생활수급자로 보지 않음");
assert.ok(g.GLOSSARY.every((x) => x.source.url.startsWith('https://')));
console.log('Content helper checks passed');
