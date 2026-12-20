// lib/seo.ts — title·description 규칙 확인 (node tests/seo.test.cjs)
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');

function load(file) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  const req = (id) => (id.startsWith('./') ? load(id.slice(2) + '.ts') : require(id));
  new Function('exports', 'require', 'module', code)(mod.exports, req, mod);
  return mod.exports;
}
const seo = load('seo.ts');
const endsSentence = (s) => /[.?!]$/.test(s);

// 조사
assert.equal(seo.josa('부모급여', '은', '는'), '부모급여는');
assert.equal(seo.josa('출산지원금', '은', '는'), '출산지원금은');
assert.equal(seo.josa('올해의 K-스타트업(舊. 도전! K-스타트업)', '은', '는'), '올해의 K-스타트업(舊. 도전! K-스타트업)은');
assert.equal(seo.josa('K-Startup', '은', '는'), 'K-Startup은(는)');

// title
assert.equal(seo.programTitle('부모급여 지원', '2026-11-04T00:00:00Z'), '부모급여 지원 신청방법·대상·금액 (2026)');
assert.equal(seo.programTitle('2026년 웹툰 IP 창업지원센터 입주기업 모집'), '2026년 웹툰 IP 창업지원센터 입주기업 모집 신청방법·대상·금액');
// 교육·서비스형은 '금액' 이 맞지 않는다 (사회통합프로그램·법문화교육) — 지원 유형으로 꼬리말을 가른다
assert.equal(seo.programTitle('사회통합프로그램', '2026-11-06', '프로그램/서비스(서비스) / 년'), '사회통합프로그램 신청방법·대상·내용 (2026)');
assert.equal(seo.programTitle('키친인큐베이터 25기 모집', '2026-11-06', '시설ㆍ공간ㆍ보육'), '키친인큐베이터 25기 모집 신청방법·대상·내용 (2026)');
assert.equal(seo.programTitle('신혼부부 주택자금 대출이자 지원사업', '2026-11-06', '현금지급 / 년'), '신혼부부 주택자금 대출이자 지원사업 신청방법·대상·금액 (2026)');
// 사업명이 '신청'으로 끝나면 뒤의 '신청방법'과 겹치지 않는다 (2026-12-20, 온누리상품권)
assert.equal(
  seo.programTitle('온누리상품권 가맹점 등록, 전통시장·골목형상점가 상인 신청', '2026-12-20'),
  '온누리상품권 가맹점 등록, 전통시장·골목형상점가 상인 신청방법·대상·금액 (2026)'
);
assert.ok(!seo.programTitle('온누리상품권 가맹점 등록, 전통시장·골목형상점가 상인 신청', '2026-12-20').includes('신청 신청방법'));
assert.equal(seo.programTitle('지원금 재신청', '2026-12-20'), '지원금 재신청 대상·금액 (2026)');
assert.equal(seo.isCashBenefit(''), true, '유형을 모르면 기존 제목 유지');

// description — 원문 필드가 지저분한 사업 (요약 없음)
const raw = seo.programDescription({
  name: '경남 의령군 출산지원금', category: '출산', region: '경남', district: '의령군',
  amount: '출생아당 200만원 이상의 이용권(국민행복카드)\n* 24.1.1일 이후 출생한 아동부터는 첫째아 200만원', deadline: '상시',
});
assert.ok(endsSentence(raw), raw);
assert.ok(raw.length >= seo.DESC_MIN && raw.length <= seo.DESC_MAX, `${raw.length}: ${raw}`);
assert.match(raw, /경남 의령군에서 받을 수 있는 출산 지원사업이에요/);
assert.match(raw, /출생아당 200만원 이상의 이용권\(국민행복카드\)이에요/);
assert.ok(!raw.includes('*'));

// 요약 있는 사업
const refined = seo.programDescription({
  name: '한국외국어대학교 창업보육센터 입주기업 모집', summary: '한국외국어대학교 창업보육센터가 예비·초기 창업자 입주기업을 모집합니다.',
  category: '창업', region: '경기', amount: '홈페이지 확인', deadline: '2026-11-03 ~ 2026-11-22',
});
assert.ok(endsSentence(refined) && refined.length <= seo.DESC_MAX, refined);
assert.match(refined, /^한국외국어대학교 창업보육센터가/);
assert.match(refined, /2026-11-03부터 2026-11-22까지예요/);
assert.ok(!refined.includes('홈페이지 확인'));

// 아주 긴 요약 문장은 건너뛰고 템플릿으로 채운다 (자르지 않는다)
const long = seo.programDescription({ name: '긴 사업', summary: '가'.repeat(200) + '요.', category: '청년' });
assert.ok(!long.includes('가가가') && endsSentence(long), long);

// 고정 문구 맞추기
const fit = seo.fitDescription('첫 문장이에요. ' + '두 번째 문장은 꽤 길어요 '.repeat(12) + '끝이에요.');
assert.equal(fit, '첫 문장이에요.');
console.log('SEO title/description checks passed');

// 2차 가공된 금액(이미 문장)에는 "이에요"를 붙이지 않는다
const sent = seo.programDescription({
  name: '영도 청년 자격증 응시료 지원', summary: '영도구에 사는 19~39세 미취업 청년이라면 어학·자격증 시험 응시료를 최대 10만 원까지 받을 수 있어요.',
  category: '청년', region: '부산', district: '영도구', amount: '시험 응시료 실비를 1인당 **10만 원** 한도로 지원해요. 횟수 제한은 없어요.', deadline: '2026-01-01 ~ 2026-12-31',
});
assert.ok(!/요예요|요이에요/.test(sent), sent);
// 시·도로 알아볼 수 없는 지역 값은 쓰지 않는다
const bad = seo.programDescription({ name: '이상한 사업', category: '출산', region: '2026년', district: '지자체', deadline: '상시' });
assert.ok(!bad.includes('2026년 지자체에서'), bad);
console.log('SEO sentence-amount checks passed');

// 원문 금액이 "요/다"로 끝나는 낱말로 시작해도 문장으로 오인하지 않는다 (E9)
const notSentence = seo.programDescription({ name: '시설 지원', category: '창업', region: '전국', amount: '필요 경비 지원', deadline: '상시' });
assert.ok(!notSentence.includes('필요 경비 지원.'), notSentence);
assert.match(notSentence, /지원 내용은 필요 경비 지원이에요\./);
console.log('SEO sentence-heuristic checks passed');

// 허브 title/description (D6) — 숫자가 들어가고 완결 문장, 길이 제한
assert.equal(seo.hubTitle('경남', 17, 2026), '경남 지원금·지원사업 2026 — 모집 중 17건');
assert.equal(seo.hubTitle('출산', 0, 2026), '출산 지원금·지원사업 2026');
const hd = seo.hubDescription({ name: '경남', count: 17, byCategory: { 출산: 12, 창업: 3, 청년: 2 }, districts: 9 });
assert.ok(hd.length >= seo.DESC_MIN && hd.length <= seo.DESC_MAX && endsSentence(hd), hd);
assert.match(hd, /17건.*출산 12건·창업 3건·청년 2건/);
const hd0 = seo.hubDescription({ name: '출산', count: 0, intro: '임신부터 출산 직후까지 받을 수 있는 지원을 모았어요.' });
assert.ok(hd0.startsWith('임신부터') && hd0.length <= seo.DESC_MAX, hd0);
console.log('Hub SEO checks passed');
