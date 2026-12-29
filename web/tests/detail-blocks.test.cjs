// 상세 페이지 인터랙티브 칸 — 함정·기준 변경·자가진단·서류의 fallback 사슬과 판정 (lib/detail-blocks.ts).
// 지어내지 않는 것이 규칙이다: DB 컬럼 → guide → 원문(elig_*·target) 순서로만 내려가고, 다 없으면 칸을 비운다.
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');

const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/detail-blocks.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const mod = { exports: {} };
new Function('exports', 'require', 'module', code)(mod.exports, require, mod);
const {
  parsePitfalls, parseYearChanges, parseSelfChecks, parseDocs, extractDocHints,
  selfChecksFromEligibility, selfChecksFromTarget, verdictFor, resolveDetailBlocks,
} = mod.exports;

// ── 함정 ──────────────────────────────────────────────────
assert.deepEqual(parsePitfalls(['총소득을 근로소득으로만 계산']), [{ title: '총소득을 근로소득으로만 계산', detail: '' }]);
assert.deepEqual(
  parsePitfalls([{ title: '중복 지원', detail: '두 사업을 같이 받을 수 없어요.' }, { detail: '제목 없는 항목' }]),
  [{ title: '중복 지원', detail: '두 사업을 같이 받을 수 없어요.' }, { title: '제목 없는 항목', detail: '' }],
);
assert.equal(parsePitfalls([{ title: 'a' }, { title: 'b' }, { title: 'c' }, { title: 'd' }]).length, 3, 'DB 함정은 TOP 3');
assert.equal(parsePitfalls(['a', 'b', 'c', 'd', 'e'], 5).length, 5, 'guide.mistakes 를 대신할 때는 5개까지 — 있던 내용을 숨기지 않는다');
assert.equal(parsePitfalls('<b>x</b>').length, 0, '배열이 아니면 버린다');
assert.equal(parsePitfalls([{ title: '<b>탈락</b> 사유' }])[0].title, '탈락 사유', '태그는 걷어낸다');
assert.equal(parsePitfalls([{ title: '가'.repeat(200) }])[0].title.endsWith('…'), true, '길면 자른다');
// 2026-12-07 — "외국인 등록장애인도 신청할 수 있어요" 같은 긍정 안내가 함정 3번으로 섭겼다.
// 조건을 어겼을 때의 결과(탈락·제외…)를 말하지 않는 안내 문장은 함정이 아니다.
assert.deepEqual(parsePitfalls([{ title: '외국인 등록장애인도 신청할 수 있어요' }]), [], '긍정 안내는 함정이 아니다');
assert.deepEqual(parsePitfalls([{ title: '누구나 신청 가능해요' }]), []);
assert.equal(parsePitfalls([{ title: '주소지가 다르면 탈락해요' }]).length, 1, '결과를 말하면 함정');
assert.equal(parsePitfalls([{ title: '기간을 놓치면 신청할 수 없어요' }]).length, 1, '신청할 수 없 + 결과는 함정');
assert.equal(
  parsePitfalls([
    { title: '중복 지원', detail: '두 사업을 같이 받을 수 없어요.' },
    { title: '외국인 등록장애인도 신청할 수 있어요' },
    { title: '소득 기준 초과하면 제외' },
  ]).length,
  2,
  '안내 문장만 걷어내고 함정은 남긴다',
);

// ── 전년 대비 바뀐 기준 ────────────────────────────────────
assert.deepEqual(
  parseYearChanges([{ item: '최저임금', before: '10,030원', after: '10,320원' }]),
  [{ item: '최저임금', before: '10,030원', after: '10,320원' }],
);
assert.deepEqual(parseYearChanges([{ item: '선정기준액', note: '2026년 1월부터 올라요' }]), [
  { item: '선정기준액', before: '', after: '', note: '2026년 1월부터 올라요' },
]);
assert.equal(parseYearChanges([{ item: '값 없음' }]).length, 0, '무엇이 바뀌었는지 없으면 보여 줄 게 없다');
assert.equal(parseYearChanges(Array.from({ length: 7 }, (_, i) => ({ item: `${i}`, after: '값' }))).length, 5);

// ── 자가진단 문항 ─────────────────────────────────────────
assert.deepEqual(parseSelfChecks(['만 19~34세인가요?']), [{ question: '만 19~34세인가요?' }]);
assert.deepEqual(parseSelfChecks([{ question: '재직 중인가요?', hint: '4대보험 가입자' }]), [
  { question: '재직 중인가요?', hint: '4대보험 가입자' },
]);

// elig_* 만으로도 문항을 만든다 (원문에서 뽑아 둔 구조화 값 — 추측 없음)
const elig = selfChecksFromEligibility({
  elig_age_min: 19, elig_age_max: 34, elig_regions: ['서울', '경기'], elig_requires: ['noHome', 'jobSeeker'],
  elig_income_max: 120, elig_household_min: 1, elig_household_max: 3,
});
assert.deepEqual(elig.map((s) => s.question), [
  '만 19~34세인가요?',
  '서울·경기에 살고 있나요?',
  '무주택에 해당하나요?',
  '구직 중에 해당하나요?',
  '가구 소득이 기준 중위소득 120% 이하인가요?',
  '가구원이 1~3명인가요?',
]);
assert.deepEqual(selfChecksFromEligibility({}), []);
// 2026-12-29: basicRecipient + nearPoor 는 '수급자 또는 차상위' 택1 — 질문을 두 개로 쪼개지 않고 한 문항으로 묻는다
assert.deepEqual(
  selfChecksFromEligibility({ elig_requires: ['basicRecipient', 'nearPoor'] }).map((s) => s.question),
  ['기초생활수급자 또는 차상위계층에 해당하나요?'],
);
assert.deepEqual(
  selfChecksFromEligibility({ elig_requires: ['basicRecipient'] }).map((s) => s.question),
  ['기초생활수급자에 해당하나요?'],
);
assert.deepEqual(
  selfChecksFromEligibility({ elig_requires: ['nearPoor'] }).map((s) => s.question),
  ['차상위계층에 해당하나요?'],
);

// target bullet → 항목 (문장을 그대로 — 끝을 바꾸면 말이 깨지고 사실이 흔들린다)
const fromTarget = selfChecksFromTarget('- 만 19~34세 청년\n- 부모와 따로 살고 있어요.\n- 1인 가구');
assert.deepEqual(fromTarget.map((s) => s.question), ['만 19~34세 청년', '부모와 따로 살고 있어요', '1인 가구']);
assert.deepEqual(selfChecksFromTarget(''), []);

// ── 서류 ──────────────────────────────────────────────────
assert.deepEqual(parseDocs(['주민등록등본', '주민등록등본', { name: '통장 사본' }]), ['주민등록등본', '통장 사본']);
assert.deepEqual(extractDocHints('신청할 때 주민등록등본과 통장 사본을 내요'), ['주민등록등본', '통장 사본']);
assert.deepEqual(extractDocHints('서류 안내 없음'), [], '없는 서류를 짐작해 만들지 않는다');
assert.deepEqual(extractDocHints('신분증'), ['신분증']);

// ── 판정 ──────────────────────────────────────────────────
const all = 'all';
assert.equal(verdictFor([], all), null);
assert.equal(verdictFor([null, null], all), null, '아직 아무것도 답하지 않았으면 판정하지 않는다');
assert.equal(verdictFor(['yes', 'yes'], all).level, 'high');
assert.equal(verdictFor(['yes', 'no'], all).level, 'check');
assert.equal(verdictFor(['no', 'no'], all).level, 'low');
assert.equal(verdictFor(['yes', null], all).level, 'check', '남은 항목이 있으면 확인 필요');
assert.equal(verdictFor(['yes', 'no'], 'any').level, 'high', '하나라도 해당하면(any) 가능성 높음');
assert.equal(verdictFor(['no', 'no'], 'any').level, 'low');
assert.equal(verdictFor(['no', null], 'any').level, 'check');
const verdict = verdictFor(['yes', 'no', null], all);
assert.deepEqual(verdict.missed, [1], '아니오로 답한 항목을 이유로 보여 준다');
assert.equal(verdict.title, '일부 조건 확인 필요');

// ── fallback 사슬 ─────────────────────────────────────────
// 1) DB 컬럼이 있으면 그걸 쓴다
const dbFirst = resolveDetailBlocks(
  { pitfalls: [{ title: 'DB 함정' }], year_changes: [{ item: '최저임금', after: '10,320원' }], self_check_items: ['에이?', '비?'], checklist_docs: ['주민등록등본'] },
  { mistakes: ['guide 함정'], documents: ['guide 서류'], checklist: ['가?', '나?', '다?'] },
);
assert.equal(dbFirst.pitfallsSource, 'db');
assert.equal(dbFirst.pitfalls[0].title, 'DB 함정');
assert.equal(dbFirst.selfChecks.length, 2);
assert.equal(dbFirst.docsSource, 'db');

// 2) 컬럼이 없으면 guide.mistakes·documents·checklist 로
const guideOnly = resolveDetailBlocks({ target: '- 만 19세 이상' }, { mistakes: ['중복 지원 불가'], documents: ['신분증'], checklist: ['만 19세 이상인가요?', '재직 중인가요?'] });
assert.equal(guideOnly.pitfallsSource, 'guide');
assert.deepEqual(guideOnly.pitfalls.map((p) => p.title), ['중복 지원 불가']);
assert.equal(guideOnly.docsSource, 'guide');
assert.deepEqual(guideOnly.selfChecks.map((s) => s.question), ['만 19세 이상인가요?', '재직 중인가요?']);

// 3) guide 도 없으면 elig_* → target → 서류는 원문에 적힌 이름만
const bare = resolveDetailBlocks({ elig_age_min: 65, target: '- 만 65세 이상\n- 소득인정액이 기준 이하인 분' });
assert.equal(bare.pitfallsSource, 'none');
assert.deepEqual(bare.pitfalls, [], '없는 내용을 만들어 넣지 않는다');
assert.deepEqual(bare.yearChanges, []);
assert.equal(bare.selfChecks[0].question, '만 65세 이상', '구조화 요건이 1개뿐이면 원문 조건 문장으로 — 둘 다 원문 근거다');
assert.equal(bare.docsSource, 'none');

const textDocs = resolveDetailBlocks({ target: '주민등록등본과 신분증을 준비하세요' });
assert.equal(textDocs.docsSource, 'text');
assert.deepEqual(textDocs.docs, ['주민등록등본', '신분증']);

// 4) checklist_mode="any" 는 가이드 체크리스트를 그대로 쓸 때만 이어진다
const anyMode = resolveDetailBlocks({}, { checklist: ['외국인등록증이 있나요?', '귀화했나요?'], checklistMode: 'any' });
assert.equal(anyMode.selfCheckMode, 'any');
const anyModeDb = resolveDetailBlocks({ self_check_items: ['가?', '나?'] }, { checklist: ['다?', '라?'], checklistMode: 'any' });
assert.equal(anyModeDb.selfCheckMode, 'all', 'DB 문항은 공고의 모드가 따로 없으니 all');

console.log('Detail block checks passed');
