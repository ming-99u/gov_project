// 광고 자리 — 목록 인피드 위치·상세 상단/하단 배치 (node tests/ad-placement.test.cjs)
// 정책 값(lib/ad-policy.ts)과 그 값을 쓰는 화면이 따로 놀지 않게, 값은 lib 에서, 자리는 소스에서 확인한다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { lib } = require('./_load-ts.cjs');

const policy = lib('ad-policy');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const count = (hay, needle) => hay.split(needle).length - 1;

// ── 목록 인피드 자리 ─────────────────────────────────────
// 홈 한 쪽은 12건(HOME_PAGE_SIZE) — 4번째·8번째 카드 뒤로 두 개가 그려져야 한다
const HOME_PAGE_SIZE = 12;
const homePositions = Array.from({ length: HOME_PAGE_SIZE }, (_, i) => i).filter((i) => policy.showsListAdAfter(i, HOME_PAGE_SIZE));
assert.deepEqual(homePositions, [3, 7], '홈 1페이지(12건)에 인피드 두 개 — 4번째·8번째 카드 뒤');
assert.equal(homePositions.length, 2, '홈 1페이지 인피드는 두 개');

// 예전 값(11)은 12건짜리 쪽에서 마지막 카드라 한 번도 안 그려졌다 — 그 자리로 돌아가지 않는다
assert.equal(policy.showsListAdAfter(11, 12), false, '마지막 카드 뒤에는 그리지 않는다');

// 마지막 카드 뒤 금지 — 목록 길이가 자리와 같아지면 그리지 않는다
assert.equal(policy.showsListAdAfter(3, 4), false);
assert.equal(policy.showsListAdAfter(3, 5), true, '5건이면 4번째 뒤 한 개');
assert.equal(policy.showsListAdAfter(7, 8), false);
assert.equal(policy.showsListAdAfter(7, 9), true, '9건이면 8번째 뒤에도 한 개');
assert.equal(policy.showsListAdAfter(2, 40), false, '정해진 자리(3·7) 밖에는 그리지 않는다');
assert.equal(policy.showsListAdAfter(6, 40), false);

// 긴 목록(지역·분야) — 30건이면 두 자리
const longPositions = Array.from({ length: 30 }, (_, i) => i).filter((i) => policy.showsListAdAfter(i, 30));
assert.deepEqual(longPositions, [3, 7], '긴 목록에서도 인피드는 두 개까지');

// ── 상세 상단 광고를 둘 만큼 내용이 있는지 ───────────────
assert.equal(policy.canShowPostTopAd(true, false), true, '2차 가공 본문이 있으면 상단 광고');
assert.equal(policy.canShowPostTopAd(false, true), true, '해설이 있으면 상단 광고');
assert.equal(policy.canShowPostTopAd(true, true), true);
assert.equal(policy.canShowPostTopAd(false, false), false, '공고 원문만 있는 글에는 두지 않는다 (도어웨이 방지)');

// ── 목록 화면은 모두 같은 판단 함수를 쓴다 ───────────────
for (const rel of [
  'app/HomeClient.tsx',
  'app/category/[slug]/page.tsx',
  'app/region/[sido]/[sigungu]/page.tsx',
  'components/RegionProgramList.tsx',
]) {
  const src = read(rel);
  assert.ok(src.includes('showsListAdAfter'), `${rel} 가 정책 함수를 쓴다`);
  assert.ok(!src.includes('LIST_AD_AFTER.has('), `${rel} 에 자리 판단을 다시 적지 않는다`);
}

// ── 상세: 상단(post-top)·하단(footer-banner) ─────────────
const post = read('app/post/[slug]/page.tsx');
const at = (needle) => post.indexOf(needle);

assert.ok(post.includes('slot="post-top"'), '상세에 상단 광고를 다시 넣었다');
assert.ok(post.includes('topAd &&'), '상단 광고는 내용이 있는 글에만 (canShowPostTopAd)');
assert.ok(post.includes('canShowPostTopAd(!!(post.가공본문 && post.본문_HTML), !!post.해설)'), '내용 판단은 정책 함수로');

// 순서: 제목 카드 → (용어 풀이) → post-top → 본문 → post-mid → post-bottom → … → footer-banner → 신뢰 박스 → 신청 안내
assert.ok(at('id="post-header"') < at('slot="post-top"'), '상단 광고는 제목 카드 아래');
assert.ok(at('variant="fold"') < at('slot="post-top"'), '상단 광고는 용어 풀이(휴대폰) 아래 — 첫 화면은 콘텐츠로 시작');
assert.ok(at('slot="post-top"') < at('slot="post-mid"'), '상단이 본문 중간보다 먼저');
assert.ok(at('slot="post-mid"') < at('slot="post-bottom"'), '본문 중간이 해설 끝보다 먼저');
assert.ok(at('slot="post-bottom"') < at('slot="footer-banner"'), '하단 배너는 해설 끝 광고보다 아래');
assert.ok(post.includes('slot="footer-banner"'), '상세 하단에 푸터 배너를 넣었다');
assert.ok(at('신청 전에 같이 보면 좋아요') < at('slot="footer-banner"'), '하단 배너는 신청 전에 같이 보면 좋아요 아래');
assert.ok(at('slot="footer-banner"') < at('<Card id="apply-cta"'), '하단 배너는 신청 안내 카드보다 위 — 외부 신청 버튼과 떨어진다');
assert.ok(at('slot="footer-banner"') < at('<TrustBox'), '하단 배너는 신뢰 박스 앞');

// 상세 광고는 네 자리 — 늘어나면 정책 개수(4)와 함께 고쳐야 한다
const postSlots = ['post-top', 'post-mid', 'post-bottom', 'footer-banner'].map((s) => count(post, `slot="${s}"`));
assert.deepEqual(postSlots, [1, 3, 1, 1], 'post-mid 는 본문 세 갈래(가공본문/원문/폴백)에 각각 하나');
assert.equal(count(post, 'slot="footer-banner"'), 1, '푸터 배너는 상세에 한 번');

// ── /open: 인피드 두 자리 ────────────────────────────────
const open = read('app/open/page.tsx');
assert.equal(count(open, 'slot="list-feed"'), 2, '/open 인피드는 두 개');
assert.equal(count(open, '{!thin && ('), 2, '두 자리 모두 얇은 화면에서는 그리지 않는다');
assert.ok(open.indexOf('open-closing') < open.indexOf('slot="list-feed"'), '첫 인피드는 7일 안에 마감 목록 뒤');
assert.ok(
  open.indexOf('open-period') < open.indexOf('slot="list-feed"', open.indexOf('slot="list-feed"') + 1),
  '두 번째 인피드는 마감일 있는 공고 뒤',
);

// ── 슬롯 정의: 되살린 두 단위가 실제 ID 를 갖고 있다 ──────
const slotSrc = read('components/AdSlot.tsx');
assert.ok(/"post-top":\s*"1719175963"/.test(slotSrc));
assert.ok(/"footer-banner":\s*"5696015195"/.test(slotSrc));
assert.ok(!/"footer-banner"[^\n]*쓰지 않는다/.test(slotSrc), '되살린 단위를 "안 쓴다"고 적어 두지 않는다');

console.log('Ad placement checks passed');
