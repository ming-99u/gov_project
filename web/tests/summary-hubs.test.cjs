// 지역×상황 총정리(/summary) — 주소·문구·색인 기준 (2026-12-17).
//
// 왜: 검색은 "서울 출산 지원금"처럼 지역+상황으로 들어온다. 조합 페이지가 늘어나므로
//  - 주소가 흔들리지 않고(파싱·생성이 서로 맞고),
//  - 6개 분야가 DB programs.category 와 1:1 로 맞고,
//  - 얇은 조합은 색인·광고를 하지 않는다는 규칙이 화면·사이트맵 양쪽에 같이 걸리는지
// 를 테스트한다.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { lib } = require("./_load-ts.cjs");

const hubs = lib("summary-hubs");
const web = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(web, p), "utf8");

test("상황 6종은 DB 분야와 1:1 로 맞는다", () => {
  const categories = hubs.SITUATIONS.map((s) => s.category);
  assert.deepEqual(categories, ["출산", "육아", "청년", "주거", "창업", "기타복지"]);
  assert.equal(new Set(hubs.SITUATIONS.map((s) => s.key)).size, 6, "URL 키가 겹치면 한 페이지가 다른 페이지를 덮는다");
});

test("summarySlug ↔ parseSummarySlug 왕복", () => {
  const sido = "서울";
  const situation = hubs.SITUATIONS.find((s) => s.key === "출산");
  const slug = hubs.summarySlug(sido, situation.key);
  assert.equal(slug, "서울-출산");
  const parsed = hubs.parseSummarySlug(encodeURIComponent(slug));
  assert.equal(parsed.sido, sido);
  assert.equal(parsed.situation.category, "출산");
  assert.equal(hubs.summaryHref(sido, situation.key), `/summary/${encodeURIComponent("서울-출산")}`);
});

test("모르는 시도·상황·이상한 모양은 null (페이지는 notFound)", () => {
  assert.equal(hubs.parseSummarySlug("출산"), null);
  assert.equal(hubs.parseSummarySlug("서울-없는상황"), null);
  assert.equal(hubs.parseSummarySlug("-출산"), null);
  assert.equal(hubs.parseSummarySlug("서울-"), null);
});

test("제목·설명에 지역·상황·건수가 들어가 페이지마다 다른 문장이 된다", () => {
  const situation = hubs.SITUATIONS[0];
  const a = hubs.summaryTitle("서울", situation, 12);
  const b = hubs.summaryTitle("경기", situation, 3);
  assert.notEqual(a, b);
  assert.match(a, /서울/);
  assert.match(a, /12건/);
  const d = hubs.summaryDescription({ sido: "서울", situation, local: 12, national: 5, closing: 2 });
  assert.match(d, /서울/);
  assert.match(d, /12건/);
  assert.match(d, /5건/);
  assert.match(d, /2건은 7일 안에 마감/);
});

test("가이드 → 상황 대응은 실제 가이드 slug 만 가리킨다", () => {
  const guides = lib("guides").GUIDES.map((g) => g.slug);
  for (const slug of Object.keys(hubs.GUIDE_SITUATION)) {
    assert.ok(guides.includes(slug), `없는 가이드: ${slug}`);
    assert.ok(hubs.situationByKey(hubs.GUIDE_SITUATION[slug]), `없는 상황: ${hubs.GUIDE_SITUATION[slug]}`);
  }
});

test("화면·사이트맵·광고 정책이 같은 색인 기준을 쓴다", () => {
  const page = read("app/summary/[slug]/page.tsx");
  assert.match(page, /export const revalidate = false/, "배포 때 만든 HTML 을 그대로 쓴다");
  assert.match(page, /summaryIndexable\(localCount, nationalCount\)/, "지역+전국 건수로 얇음을 판정");
  assert.match(page, /summaryIndexable\(local, national\)/, "generateStaticParams 도 같은 기준");
  assert.match(page, /{thin && <NoAds \/>}/, "얇은 조합은 광고를 거둔다");
  assert.match(page, /robots: \{ index: false, follow: true \}/, "얇은 조합은 색인도 하지 않는다");

  const sitemap = read("app/api/sitemap/route.ts");
  assert.match(sitemap, /summaryHref/, "총정리 주소를 사이트맵에 넣는다");
  assert.match(sitemap, /summaryIndexable/, "사이트맵도 페이지와 같은 기준으로 거른다");

  const policy = read("lib/ad-policy.ts");
  assert.match(policy, /pathname === "\/summary"/, "/summary 목록에도 목록 지면(인피드·레일)을 허용");
});
