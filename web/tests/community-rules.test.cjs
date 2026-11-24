// 회원 게시판 규칙 — 게이팅(맛보기 2건 + 잠금) · 입력 검증 · 방어 (node tests/community-rules.test.cjs)
//
// 지키려는 것
//  1) 비로그인에게 3번째 글부터는 **본문이 아니라 빈 문자열**이 간다 (화면 블러만으로는 소스에서 새어 나간다)
//  2) 잠근 글에는 꿀팁(결과·소요기간·서류)도 붙지 않는다
//  3) 025 마이그레이션 전 DB(테이블 없음)에서도 화면이 500 이 되지 않는다 — 오류 코드로 알아본다
//  4) 글·댓글 쓰기는 서버가 로그인 회원을 확인한 뒤에만 저장한다
//  5) 마이그레이션은 RLS 를 켜고 정책을 두지 않는다(service_role 전용)
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

/** import 가 없는 순수 모듈을 CommonJS 로 옮겨 실행 */
function loadPure(rel) {
  const code = ts.transpileModule(fs.readFileSync(path.join(root, rel), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const m = { exports: {} };
  new Function('exports', 'require', 'module', code)(m.exports, require, m);
  return m.exports;
}

const R = loadPure('lib/community-rules.ts');

// ── 맛보기 2건 ───────────────────────────────────────────────
assert.equal(R.PREVIEW_LIMIT, 2, '상세 페이지 맛보기는 2건');

const rows = [
  { id: 1, content: '첫 번째 글 본문입니다', tips: { outcome: '승인' } },
  { id: 2, content: '두 번째 글 본문입니다', tips: { outcome: '진행중' } },
  { id: 3, content: '세 번째 글 본문입니다', tips: { outcome: '탈락' } },
  { id: 4, content: '네 번째 글 본문입니다', tips: { outcome: '보류' } },
];

const anon = R.gateByIndex(rows, false, 2);
assert.equal(anon.items.length, 4, '잠근 글도 제목·메타는 남는다');
assert.equal(anon.lockedCount, 2, '로그인하면 볼 수 있는 글 수');
assert.equal(anon.items[0].locked, false);
assert.equal(anon.items[0].content, '첫 번째 글 본문입니다', '앞 2건은 전문');
assert.equal(anon.items[1].locked, false);
assert.equal(anon.items[2].locked, true);
assert.equal(anon.items[2].content, '', '잠근 글의 본문은 비어 있어야 한다 — 블러 뒤에 실제 글이 있으면 소스에서 샌다');
assert.equal(anon.items[2].id, 3, '잠근 글도 무슨 글인지는 알 수 있게 id 는 남긴다');

const member = R.gateByIndex(rows, true, 2);
assert.equal(member.lockedCount, 0, '로그인 회원은 전부 열람');
assert.equal(member.items.length, 4);
assert.ok(member.items.every((p) => p.locked === false && p.content.length > 0));

// 2건 이하일 때는 잠금이 없다
const short = R.gateByIndex(rows.slice(0, 2), false, 2);
assert.equal(short.lockedCount, 0);
assert.ok(short.items.every((p) => !p.locked));

// ── 앞 2줄 미리보기 ──────────────────────────────────────────
assert.deepEqual(R.excerpt('첫 줄\n\n둘째 줄\n셋째 줄'), { text: '첫 줄\n둘째 줄', truncated: true }, '빈 줄은 세지 않는다');
assert.deepEqual(R.excerpt('한 줄짜리 짧은 글'), { text: '한 줄짜리 짧은 글', truncated: false });
assert.equal(R.excerpt('').text, '');
const long = R.excerpt('가'.repeat(500), 2);
assert.equal(long.truncated, true);
assert.ok(long.text.length <= R.LIMITS.previewChars + 1, '아주 긴 한 줄은 목록 길이 상한에서 자른다');
assert.ok(long.text.endsWith('…'));

// ── 작성자 이름은 가린다 ─────────────────────────────────────
assert.equal(R.maskAuthor('강민구'), '강○○');
assert.equal(R.maskAuthor('김'), '김');
assert.equal(R.maskAuthor(''), '회원');
assert.equal(R.maskAuthor(null), '회원');
assert.equal(R.maskAuthor(undefined), '회원');
assert.ok(!R.maskAuthor('강민구').includes('민구'), '실명이 그대로 나가지 않는다');

// ── 수정·삭제 권한 ───────────────────────────────────────────
assert.equal(R.canEdit({ member_id: 'm1' }, 'm1'), true);
assert.equal(R.canEdit({ member_id: 'm1' }, 'm2'), false);
assert.equal(R.canEdit({ member_id: 'm1' }, null), false);
assert.equal(R.canEdit({}, 'm1'), false);

// ── 테이블 없음 방어 (025 실행 전) ───────────────────────────
assert.equal(R.isMissingTable({ code: '42P01' }), true, 'undefined_table');
assert.equal(R.isMissingTable({ code: 'PGRST205' }), true, 'PostgREST 스키마 캐시에 없는 테이블');
assert.equal(R.isMissingTable({ message: 'relation "public.community_posts" does not exist' }), true);
assert.equal(R.isMissingTable({ message: "Could not find the table 'public.community_posts' in the schema cache" }), true);
assert.equal(R.isMissingTable({ code: '23505', message: 'duplicate key value' }), false, '다른 오류를 테이블 없음으로 삼키지 않는다');
assert.equal(R.isMissingTable(null), false);

// ── 글 입력 검증 ─────────────────────────────────────────────
const good = R.validatePostInput({ category: 'review', title: '서울 청년월세 3주 만에 입금', content: '신청부터 입금까지 3주 걸렸고 재직증명서가 걸렸어요.' });
assert.equal(good.ok, true);
assert.equal(good.value.tipOutcome, null, '비워 두면 null');
assert.equal(
  R.validatePostInput({ category: 'question', title: '재직증명서 질문', content: '최근 1개월 것만 되나요?', tipOutcome: '승인' }).value.tipOutcome,
  null,
  '질문에는 결과 칸이 붙지 않는다',
);
assert.equal(R.validatePostInput({ category: 'review', title: '짧', content: '내용입니다 충분히 길게' }).ok, false);
assert.equal(R.validatePostInput({ category: 'review', title: '제목입니다', content: '짧음' }).ok, false, '내용 10자 미만');
assert.equal(R.validatePostInput({ category: 'etc', title: '제목입니다', content: '내용입니다 충분히 길게' }).ok, false, '분류는 정해진 셋만');
assert.equal(R.validatePostInput({ category: 'review', title: 'ㄱ'.repeat(200), content: '내용입니다 충분히 길게' }).ok, false, '제목 길이 상한');
assert.equal(R.validatePostInput(null).ok, false);
const trimmed = R.validatePostInput({ category: 'review', title: '  제목  ', content: '  내용입니다 충분히 길게  ' });
assert.equal(trimmed.value.title, '제목');
assert.equal(trimmed.value.content, '내용입니다 충분히 길게');
assert.equal(R.validatePostInput({ category: 'review', title: '제목', content: '가'.repeat(6000) }).ok, false, '본문 길이 상한');

// ── 댓글 입력 검증 ───────────────────────────────────────────
assert.equal(R.validateCommentInput({ content: '좋은 정보 감사해요' }).ok, true);
assert.equal(R.validateCommentInput({ content: 'ㄱ' }).ok, false);
assert.equal(R.validateCommentInput({ content: '답글입니다', parentId: 'p1' }).value.parentId, 'p1');
assert.equal(R.validateCommentInput({ content: '답글입니다' }).value.parentId, null);

// ── 주소 값 ─────────────────────────────────────────────────
assert.equal(R.isUuid('3f2504e0-4f89-11d3-9a0c-0305e82c3301'), true);
assert.equal(R.isUuid('community'), false, 'UUID 가 아니면 DB 에 넘기지 않는다');
assert.equal(R.isUuid('3f2504e0-4f89-11d3-9a0c'), false);
assert.equal(R.isUuid(null), false);
assert.equal(R.shortDate('2026-11-24T12:34:56Z'), '2026.11.24');
assert.equal(R.shortDate(null), '');
assert.equal(R.validatePostInput({ category: 'suggestion', title: '오타 제보', content: '마감일이 지난 공고가 목록에 있어요' }).value.category, 'suggestion');

// ── 마이그레이션: RLS 켜고 정책 없음 ──────────────────────────
const sql = fs.readFileSync(path.join(root, '..', 'pipeline', 'sql', 'migrations', '025_community_reviews.sql'), 'utf8');
const sqlCode = sql.replace(/--.*$/gm, '');
assert.ok(/CREATE TABLE IF NOT EXISTS community_posts/.test(sqlCode), '글 테이블');
assert.ok(/CREATE TABLE IF NOT EXISTS community_comments/.test(sqlCode), '댓글 테이블');
assert.ok(/ALTER TABLE community_posts\s+ENABLE ROW LEVEL SECURITY/.test(sqlCode), '글 테이블 RLS');
assert.ok(/ALTER TABLE community_comments\s+ENABLE ROW LEVEL SECURITY/.test(sqlCode), '댓글 테이블 RLS');
assert.equal(/CREATE\s+POLICY/i.test(sqlCode), false, '정책을 두지 않아 service_role 전용이 된다');
assert.ok(/CHECK \(category IN \('review', 'question', 'suggestion'\)\)/.test(sqlCode), '분류는 셋만');
assert.ok(/program_id\s+TEXT\s+REFERENCES programs\(id\) ON DELETE SET NULL/.test(sqlCode), '사업이 내려가도 회원 글은 남긴다');

// ── 서버 라우트: 쓰기 전에 로그인 확인 ───────────────────────
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const postsRoute = read('app/api/community/posts/route.ts');
assert.ok(/currentMember\(\)/.test(postsRoute), '글 쓰기는 세션 회원을 확인한다');
assert.ok(/status: 401/.test(postsRoute), '비로그인 글쓰기는 401');
const detailRoute = read('app/api/community/posts/[id]/route.ts');
assert.ok(/member \? await listComments\(id, viewer\) : \[\]/.test(detailRoute), '댓글은 로그인 회원에게만 내려간다');
assert.ok(/eq\("member_id", memberId\)/.test(read('lib/community.ts')), '수정·삭제는 작성자 조건을 SQL 에 함께 건다');
const commentsRoute = read('app/api/community/posts/[id]/comments/route.ts');
assert.ok((commentsRoute.match(/unauthorized\(\)/g) || []).length >= 3, '댓글 GET·POST·DELETE 모두 로그인 필요');

// ── 클라이언트 컴포넌트가 서버 전용 모듈을 끌어오지 않는다 ────
for (const file of ['components/CommunityBoard.tsx', 'components/CommunityPostView.tsx', 'components/CommunityProgramReviews.tsx', 'components/CommunityComposer.tsx']) {
  const src = read(file);
  assert.equal(/from "@\/lib\/community"/.test(src), false, `${file} 는 supabase 클라이언트를 가진 lib/community 를 임포트하면 안 된다`);
}

console.log('community-rules: all assertions passed');
