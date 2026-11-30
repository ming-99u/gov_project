// 후기 카드 전체 클릭 — 카드를 눌러도 그 후기의 게시판 글로 가게 (2026-11-30)
// (node tests/review-card-link.test.cjs)
//
// 지키려는 것
//  1) 웹 후기 카드가 게시판 글을 찾는 키가 파이프라인과 **같은 규칙**(원문 주소 sha1 앞 16자)이다 —
//     pipeline.py review_source_key 가 바뀌면 카드가 조용히 링크를 잃으므로 두 곳을 여기서 견준다
//  2) 키가 맞는 후기만 링크가 되고, 글을 못 찾은 후기는 링크 없이 그대로 보인다
//  3) 카드 목록·상세·후기 칸 모두 카드 전체를 덮는 링크(stretched link)를 쓴다 — 제목·"전체 보기" 글자만
//     링크이던 모양으로 되돌아가지 않게. 안쪽 버튼(수정·삭제)은 z-20 으로 위에 있어 눌린다
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function load(rel) {
  const code = ts.transpileModule(read(rel), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  new Function('exports', 'require', 'module', code)(mod.exports, require, mod);
  return mod.exports;
}

const { reviewSourceKey, reviewHrefs } = load('lib/review-key.ts');

// ── 1) 파이프라인과 같은 키 ────────────────────────────────────
// 기대값은 pipeline.py review_source_key 로 계산했다 (hashlib.sha1(url.strip().encode()).hexdigest()[:16])
assert.equal(reviewSourceKey('https://blog.naver.com/example/123'), '4549bb8bb15ce320');
assert.equal(reviewSourceKey(' https://tistory.com/a?b=1 '), '393f7022fd009d1d', '앞뒤 공백은 파이프라인처럼 떼고 센다');
assert.equal(reviewSourceKey(''), 'da39a3ee5e6b4b0d', '빈 주소도 같은 규칙으로 센다(링크는 안 붙는다)');
assert.equal(reviewSourceKey('https://blog.naver.com/example/123').length, 16);
assert.equal(
  reviewSourceKey('https://a.example/1') === reviewSourceKey('https://a.example/2'),
  false,
  '주소가 다르면 키도 다르다',
);

// 파이프라인 쪽 규칙이 그대로인지 (한쪽만 바뀌면 카드가 조용히 링크를 잃는다)
const pipelinePy = fs.readFileSync(path.join(root, '..', 'mcp', 'gov_data', 'src', 'gov_data', 'core', 'pipeline.py'), 'utf8');
assert.match(
  pipelinePy,
  /def review_source_key\(url[\s\S]{0,300}?hashlib\.sha1\([\s\S]{0,80}?\.strip\(\)\.encode\("utf-8"\)\)\.hexdigest\(\)\[:16\]/,
  'pipeline.py review_source_key 는 원문 주소 sha1 앞 16자 그대로여야 한다',
);

// ── 2) 링크는 키가 맞는 후기에만 ───────────────────────────────
const reviews = [
  { url: 'https://blog.naver.com/example/123', summary: '가', date: '2026-11' },
  { url: 'https://blog.naver.com/example/456', summary: '나', date: '2026-11' },
];
const hrefs = reviewHrefs(reviews, { '4549bb8bb15ce320': '11111111-1111-1111-1111-111111111111' });
assert.deepEqual(hrefs, { 'https://blog.naver.com/example/123': '/community/11111111-1111-1111-1111-111111111111' });
assert.deepEqual(reviewHrefs(reviews, {}), {}, '게시판 글을 못 찾으면 링크가 없다');
assert.deepEqual(reviewHrefs([], { '4549bb8bb15ce320': 'x' }), {});
// 앞뒤 공백이 있는 주소도 같은 후기로 본다
assert.deepEqual(
  reviewHrefs([{ url: ' https://tistory.com/a?b=1 ' }], { '393f7022fd009d1d': 'p1' }),
  { ' https://tistory.com/a?b=1 ': '/community/p1' },
);

// ── 3) 카드 전체 클릭 모양 ─────────────────────────────────────
const card = read('components/CommunityPostCard.tsx');
assert.match(card, /absolute inset-0 z-10/, '카드 전체를 덮는 링크가 있어야 한다');
assert.match(card, /relative z-20[^"]*"[\s\S]{0,300}(수정|삭제)/, '수정·삭제 버튼은 덮은 링크 위(z-20)에 둔다');
assert.equal(/<Heading[\s\S]{0,200}<Link/.test(card), false, '제목 안에 링크를 넣지 않는다(카드 링크와 겹친다)');

const programReviews = read('components/CommunityProgramReviews.tsx');
assert.match(programReviews, /<CommunityPostCard[\s\S]{0,200}href=\{`\/community\/\$\{post\.id\}`\}/, '상세 후기 칸 카드도 그 글로 가야 한다');

const webReviews = read('components/ProgramReviews.tsx');
assert.match(webReviews, /hrefs\?: Record<string, string>/, '웹 후기 카드는 서버가 맞춘 링크를 받는다');
assert.match(webReviews, /absolute inset-0 z-10/, '웹 후기 카드도 카드 전체가 링크다');
assert.match(webReviews, /\/community\?category=review/, '후기 게시판으로 가는 길도 남긴다');

const page = read('app/post/[slug]/page.tsx');
assert.match(page, /reviewIndexByProgram\(/, '상세는 배지 개수와 카드 링크를 한 조회로 얻는다');
assert.match(page, /<ProgramReviews[^>]*hrefs=\{webReviewHrefs\}/, '상세가 웹 후기 카드 링크를 넘긴다');
assert.match(page, /const reviewTotal = reviewIndex\.memberTotal/, '배지는 배지가 가리키는 칸(회원 후기)의 글만 센다');

console.log('review-card-link: ok');
