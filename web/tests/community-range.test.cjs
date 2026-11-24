// 회원 게시판 목록의 빈 구간 — offset 이 총 건수를 넘어도 500 이 아니라 "더 볼 글 없음" 이어야 한다
// (2026-11-24 PR #55 프로덕션: GET /api/community/posts?offset=1 이 PGRST103(416) 으로 500)
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
function loadPure(rel) {
  const code = ts.transpileModule(fs.readFileSync(path.join(root, rel), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const m = { exports: {} };
  new Function('exports', 'require', 'module', code)(m.exports, require, m);
  return m.exports;
}

const R = loadPure('lib/community-rules.ts');

// ── 빈 구간 판정 ─────────────────────────────────────────────
assert.equal(R.isEmptyRange(0, 0), false, 'offset 0 은 첫 페이지 — 빈 구간이 아니다');
assert.equal(R.isEmptyRange(0, 5), false);
assert.equal(R.isEmptyRange(1, 0), true, '글 0건에서 offset 1 은 빈 구간');
assert.equal(R.isEmptyRange(20, 20), true, 'offset 이 총 건수와 같으면 이미 끝');
assert.equal(R.isEmptyRange(19, 20), false, '마지막 글은 보여 준다');
assert.equal(R.isEmptyRange(5, undefined), false, '총 건수를 모르면 단정하지 않는다');
assert.equal(R.isEmptyRange(NaN, 3), false);

// ── 416 / PGRST103 인식 ─────────────────────────────────────
assert.equal(R.isRangeNotSatisfiable({ code: 'PGRST103', message: 'Requested range not satisfiable' }), true);
assert.equal(R.isRangeNotSatisfiable({ message: 'HTTP 416 Range Not Satisfiable' }), true);
assert.equal(R.isRangeNotSatisfiable({ details: 'range not satisfiable' }), true);
assert.equal(R.isRangeNotSatisfiable({ code: '42P01', message: 'relation does not exist' }), false);
assert.equal(R.isRangeNotSatisfiable(null), false);

// ── listBoardPosts 가 둘 다 쓰는지 (DB 없이 소스로 확인) ─────
const src = fs.readFileSync(path.join(root, 'lib/community.ts'), 'utf8');
const body = src.slice(src.indexOf('export async function listBoardPosts'));
const fn = body.slice(0, body.indexOf('\n}\n'));
assert.ok(/isEmptyRange\(offset, total\)/.test(fn), '조회 전에 offset >= total 을 거른다');
assert.ok(/isRangeNotSatisfiable\(error\)/.test(fn), '경합(416)이 나도 빈 목록으로 끝낸다');
assert.ok(/countBoardPosts\(/.test(fn), '빈 목록과 함께 실제 총 건수를 돌려준다');
console.log('Community range checks passed');
