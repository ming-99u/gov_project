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
assert.equal(t[0].amounts[0], 1368021); // 1인 2,736,042 × 50% (2027년)
assert.equal(t[3].amounts[0], 3464942); // 4인 6,929,885 × 50% (원 미만 버림)
const g = load('glossary.ts');
const found = g.findTerms('본인과 배우자의 소득인정액이 기준 중위소득 50% 이하인 차상위계층').map((x) => x.slug);
assert.deepEqual(found, ['median-income', 'income-recognition', 'near-poor']);
assert.equal(g.findTerms('기초연금 수급자').length, 0, "'수급자'만으로는 기초생활수급자로 보지 않음");
assert.ok(g.GLOSSARY.every((x) => x.source.url.startsWith('https://')));
console.log('Content helper checks passed');

// 후기(reviews) — https·작성 연월·최대 3개, 단축·광고 링크 거부
const pg = load('program-guide.ts');
const parsed = pg.parseGuide({
  reviews: [
    { summary: '주민센터에 방문해서 신청했는데 2주쯤 뒤에 첫 지급이 들어왔어요.', headline: '방문 신청, 2주 뒤 첫 지급', site: '네이버 블로그', url: 'https://blog.naver.com/a/1', date: '2026-09' },
    { summary: '단축 링크', site: 'x', url: 'https://bit.ly/abc', date: '2026-09' },
    { summary: '날짜 없음', site: 'x', url: 'https://blog.example.com/2' },
    { summary: 'http 링크', site: 'x', url: 'http://blog.example.com/3', date: '2026-01' },
    { summary: '둘', site: '티스토리', url: 'https://a.tistory.com/1', date: '2025-12-03' },
    { summary: '셋', site: '티스토리', url: 'https://b.tistory.com/1', date: '2026-02' },
    { summary: '넷', site: '티스토리', url: 'https://c.tistory.com/1', date: '2026-03' },
  ],
});
assert.equal(parsed.reviews.length, 3);

// 체크리스트 관계 — any 는 "이 중 하나", 모르면 all. 항목 없으면 mode 도 없다
assert.equal(pg.parseGuide({ checklist: ['외국인등록증이 있나요?', '귀화했나요?'], checklist_mode: 'any' }).checklistMode, 'any');
assert.equal(pg.parseGuide({ checklist: ['만 19~34세인가요?'] }).checklistMode, 'all');
assert.equal(pg.parseGuide({ checklist: ['a'], checklist_mode: 'weird' }).checklistMode, 'all');
assert.equal(pg.parseGuide({ faq: [{ q: 'q', a: 'a' }] }).checklistMode, undefined);
assert.deepEqual(parsed.reviews.map((r) => r.site), ['네이버 블로그', '티스토리', '티스토리']);
assert.equal(parsed.reviews[1].date, '2025-12');
// 후기 제목(headline) — 있으면 읽고, 옛 후기처럼 없으면 칸 자체가 없다 (규칙 9항, 2026-11-30)
assert.equal(parsed.reviews[0].headline, '방문 신청, 2주 뒤 첫 지급');
assert.ok(!('headline' in parsed.reviews[1]));
assert.equal(pg.parseGuide({ reviews: [{ summary: '가'.repeat(650), site: 'x', url: 'https://a.tistory.com/1', date: '2026-02' }] }).reviews[0].summary.length, 650);
console.log('Review parsing checks passed');

// 회원 후기 팁(site_tips) — 사이트 후기에서 정리한 문장만, 최대 4개, 문자열·{text} 둘 다 받는다
const siteTips = pg.parseGuide({
  site_tips: ['등본은 미리 떼어 두세요', { text: '신청부터 입금까지 3주 걸렸어요' }, { text: '  ' }, '다섯'],
});
assert.deepEqual(siteTips.siteTips, ['등본은 미리 떼어 두세요', '신청부터 입금까지 3주 걸렸어요', '다섯']);
assert.equal(pg.parseGuide({ site_tips: [1, null, {}] }), null); // 쓸 만한 문장이 없으면 칸도 없다
assert.equal(pg.parseGuide({ site_tips: Array.from({ length: 6 }, (_, i) => `팁 ${i}`) }).siteTips.length, 4);
console.log('Site tip parsing checks passed');
