const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const code = ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname,'../lib/regions.ts'),'utf8'), { compilerOptions: {module: ts.ModuleKind.CommonJS} }).outputText;
const mod = {exports:{}}; new Function('exports','require','module',code)(mod.exports,require,mod);
assert.equal(typeof mod.exports.regionalScope, 'function', 'regional scope must include national and province programs');
const scope = mod.exports.regionalScope('서울','강남구');
assert.match(scope, /region.eq.전국/);
assert.match(scope, /서울특별시/);
assert.match(scope, /district.eq.강남구/);
assert.match(scope, /district.is.null/);
assert.ok(!scope.includes('region.is.null'));
assert.equal(mod.exports.regionalScope('invalid','x'), null);
assert.equal(mod.exports.regionalScope('서울','x),region.eq.부산'), mod.exports.regionalScope('서울',''));
console.log('Regional scope checks passed');

// 시도 키 — URL(/region/제주)·화면·DB 표기가 한 키로 모여야 한다 (예전엔 제주만 키가 "제주도" 여서 /region/제주 가 0건)
const { SIDO_LIST, SIDO_ALIASES, VALID_REGIONS, normalizeSido, sidoAliases } = mod.exports;
for (const s of SIDO_LIST) assert.ok(VALID_REGIONS.has(s), `SIDO_LIST 의 ${s} 는 SIDO_ALIASES 의 키여야 한다`);
assert.equal(SIDO_LIST.length, Object.keys(SIDO_ALIASES).length, 'SIDO_LIST 와 SIDO_ALIASES 는 같은 시도를 담는다');
assert.equal(normalizeSido('제주'), '제주');
assert.equal(normalizeSido('제주도'), '제주');
assert.equal(normalizeSido('제주특별자치도'), '제주');
assert.deepEqual(sidoAliases('제주'), ['제주', '제주도', '제주특별자치도']);
assert.deepEqual(sidoAliases('제주도'), sidoAliases('제주'), 'DB 표기로 들어와도 같은 조회 범위');
assert.deepEqual(sidoAliases('화성'), ['화성'], '모르는 값은 그대로 한 개');
assert.match(mod.exports.regionalScope('제주', ''), /제주도/);
assert.equal(mod.exports.regionalScope('제주도', ''), mod.exports.regionalScope('제주', ''));
console.log('Sido key checks passed');
