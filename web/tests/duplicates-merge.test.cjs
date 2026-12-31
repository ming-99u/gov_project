// 같은 제도 2건 중복 — 한 글만 공개하고, 내린 글 주소는 대표 글로 301 (2026-12-10 점검)
// (node tests/duplicates-merge.test.cjs)
//
// 지키려는 것
//  1) 중복으로 내린 글은 화면 목록에서 빠진다 (isMergedDuplicateSlug · withoutMergedDuplicates)
//  2) 그 글의 주소(/post/<slug>)는 404 가 아니라 대표 글 주소로 **301** 된다 — 이미 색인·공유된 링크가 살아 있다
//  3) 대표 글은 목록에서 빠지지 않는다 (사라지는 글은 중복 쪽뿐)
//  4) /search?q= 는 404 가 아니라 홈 검색(/?q=)으로 301 — 화면 검색은 ?q= 다
const assert = require("node:assert/strict");
const test = require("node:test");
const { lib } = require("./_load-ts.cjs");
const nextConfig = require("../next.config.js");
const data = require("../lib/merged-duplicates.json");

const dup = lib("duplicates");
const openHub = lib("open-hub");

// 마감일을 박아 두면 그날이 지나 테스트만 빨개진다 — 오늘(KST) 기준으로 만든다 (2026-12-31)
const kstDateAfter = (days) => {
  const kst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const d = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() + days));
  return d.toISOString().slice(0, 10);
};

test("데이터 — 대표 글과 중복 글이 다르고, 대표 글은 다시 다른 글의 중복이 아니다", () => {
  const slugs = new Set(data.entries.map((d) => d.slug));
  assert.equal(slugs.size, data.entries.length, "같은 slug 가 두 번 들어 있다");
  for (const entry of data.entries) {
    assert.ok(entry.slug && entry.into, "slug·into 는 필수");
    assert.notEqual(entry.slug, entry.into, "자기 자신으로 301 하면 무한 루프");
    assert.ok(!slugs.has(entry.into), `대표 글 ${entry.into} 이 다른 항목의 중복으로 내려가 있다`);
    assert.ok(entry.keptBecause && entry.keptBecause.length > 20, "왜 이쪽을 대표로 남겼는지 적어 둔다");
  }
});

test("부산 산후조리비 — 복지로 글이 내려가고 정부24 글(00aa72c5)이 대표", () => {
  const hidden = "부산-산후조리비-출생아-1인당-최대-100만원-1c8a6116";
  const rep = "부산형-산후조리비-출생아-1인당-최대-100만원-00aa72c5";
  assert.equal(dup.isMergedDuplicateSlug(hidden), true);
  assert.equal(dup.isMergedDuplicateSlug(rep), false);
  assert.equal(dup.mergedIntoSlug(hidden), rep);
  assert.equal(dup.mergedIntoSlug(rep), undefined);
  assert.deepEqual(
    dup.withoutMergedDuplicates([{ slug: hidden }, { slug: rep }, { slug: "다른-글-0000" }]).map((r) => r.slug),
    [rep, "다른-글-0000"]
  );
  // slug 가 없는 행(기존 목록의 방어 코드)도 그대로 남는다
  assert.equal(dup.withoutMergedDuplicates([{ slug: null }]).length, 1);
});

test("/open — 내린 글은 목록에서 빠지고 대표 글만 남는다", () => {
  const hidden = "부산-산후조리비-출생아-1인당-최대-100만원-1c8a6116";
  const rep = "부산형-산후조리비-출생아-1인당-최대-100만원-00aa72c5";
  const future = kstDateAfter(3);
  const hub = openHub.buildOpenHub([
    { slug: hidden, name: "부산 산후조리비", region: "부산", application_end: future },
    { slug: rep, name: "부산형 산후조리비", region: "부산", application_end: future },
  ]);
  assert.deepEqual(hub.all.map((i) => i.slug), [rep]);
  assert.equal(hub.total < 0, false);
  assert.equal(hub.regions.find((r) => r.name === "부산").count, 1); // 지역 건수도 한 글만 센다
});

test("next.config — 중복 글 주소는 대표 글로 301", async () => {
  const redirects = await nextConfig.redirects();
  const bySource = new Map(redirects.map((r) => [r.source, r]));
  for (const entry of data.entries) {
    const rule = bySource.get(`/post/${encodeURIComponent(entry.slug)}`);
    assert.ok(rule, `${entry.slug} 리다이렉트가 없다`);
    assert.equal(rule.destination, `/post/${encodeURIComponent(entry.into)}`);
    assert.equal(rule.statusCode, 301); // permanent:true 를 쓰면 308 이 된다 — 기존 규칙과 같이 301
    assert.ok(!rule.permanent, "statusCode 와 permanent 를 함께 쓰지 않는다 (Next 규칙)");
  }
});

test("next.config — /search 는 홈 검색으로 301 (에이전트가 추측하는 주소)", async () => {
  const redirects = await nextConfig.redirects();
  const rule = redirects.find((r) => r.source === "/search");
  assert.ok(rule, "/search 리다이렉트가 없다");
  assert.equal(rule.destination, "/");
  assert.equal(rule.statusCode, 301);
  // 쿼리(?q=)는 Next 가 destination 에 그대로 붙인다 — destination 에 쿼리를 넣으면 중복된다
  assert.ok(!rule.destination.includes("?"), "/search destination 에 쿼리를 넣지 않는다");
});

test("next.config — 같은 source 가 두 번 나오면 빌드가 죽는다", async () => {
  const redirects = await nextConfig.redirects();
  const sources = redirects.map((r) => r.source);
  assert.equal(new Set(sources).size, sources.length, "중복 source 리다이렉트");
});
