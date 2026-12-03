// lib/compare-hubs.ts — 지역별 같은 제도 비교 허브와 글 하단 자동 링크
// node tests/compare-hubs.test.cjs
//
// 2026-12-04 수집: 참전유공자 사망위로금이 7개 지역, 장학금이 4건, 출산·첫돌 축하금이 여러 곳.
// 개별 글 제목만 보고 허브를 붙이는 규칙이라, 제목이 바뀌어도 규칙 하나로 따라간다.
const assert = require("node:assert/strict");
const { lib } = require("./_load-ts.cjs");

const hubs = lib("compare-hubs");

// slug 는 주소가 되므로 중복이 없어야 한다
const slugs = hubs.REGIONAL_HUBS.map((h) => h.slug);
assert.equal(new Set(slugs).size, slugs.length, "허브 slug 가 겹친다");

// 오늘 발행된 실제 제목으로 확인
const cases = [
  ["부산 남구 참전유공자 사망위로금 지원", "veterans-memorial"],
  ["함양군 참전유공자 사망위로금", "veterans-memorial"],
  ["보성군 장학생 선발 지원", "regional-scholarship"],
  ["서대문구 임신축하금 지원", "regional-childbirth"],
  ["광진구 첫돌축하금 지원", "regional-childbirth"],
  ["파주시 청년월세 월 10만원 지원", null],
  ["여주시 상수도요금 감면", null],
  // 명예수당은 살아 계신 분께 주는 다른 제도 — 사망위로금 허브에 붙이지 않는다
  ["부산 남구 참전유공자 명예수당", null],
  ["", null],
];
for (const [title, want] of cases) {
  const hub = hubs.regionalHubFor(title);
  assert.equal(hub ? hub.slug : null, want, `${title} → ${hub ? hub.slug : "null"} (원하는 값 ${want})`);
}

// 허브는 이름 낱말을 갖고 있어야 표를 채울 수 있다
for (const h of hubs.REGIONAL_HUBS) {
  assert.ok(h.keywords.length >= 2, `${h.slug}: 검색 낱말이 2개 이상이어야 한다`);
  assert.ok(h.amountLabel, `${h.slug}: 표의 금액 열 이름이 필요하다`);
  assert.ok(h.title && h.description && h.short && h.question, `${h.slug}: 화면 문구가 비었다`);
}

// 제목 없음·공백은 null
assert.equal(hubs.regionalHubFor(undefined), null);
assert.equal(hubs.regionalHubFor("   "), null);

// 없는 slug 는 null (페이지는 notFound)
assert.equal(hubs.regionalHub("없는-허브"), null);
assert.equal(hubs.regionalHub("veterans-memorial").slug, "veterans-memorial");

// 고단가 동선은 사이트에 있는 계산기 주소만 가리킨다
for (const g of hubs.HIGH_VALUE_GUIDES) {
  assert.ok(g.href.startsWith("/calculator/"), `계산기 주소여야 한다: ${g.href}`);
  assert.ok(g.label && g.note);
}

console.log("compare hub checks passed");
