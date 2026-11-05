// lib/page-type.ts — 측정용 페이지 유형 구분 (node tests/page-type.test.cjs)
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const code = ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname, '../lib/page-type.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const m = { exports: {} };
new Function('exports', 'require', 'module', code)(m.exports, require, m);
const t = m.exports.pageType;
const cases = {
  '/': 'home', '/post/abc-1': 'detail', '/calculator': 'calculator', '/calculator/severance': 'calculator',
  '/category/youth': 'category', '/region/경남': 'region', '/region/경남/의령군': 'sigungu', '/latest': 'latest',
  '/privacy': 'trust', '/me': 'account', '/mypage': 'account', '/auth/login': 'account', '/ask': 'account', '/menu': 'other',
};
for (const [path, want] of Object.entries(cases)) assert.equal(t(path), want, path);
console.log('Page type checks passed');
