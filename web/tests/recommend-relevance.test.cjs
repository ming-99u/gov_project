// '비슷한 공고'의 최소 조건 — 무관한 인기순 글로 빈칸을 채우지 않는다 (2026-12-15 점검)
// (node tests/recommend-relevance.test.cjs)
//
// 12-14 #165 로 추천 기준값(글 자신의 분야·지역·제목)은 채워졌는데도, 동작구 보일러(주거) 상세의
// "이런 지원사업도 있어요" 에 전북 한부모 월동비·청양군 관외 대학생이 그대로 나갔다.
// 원인은 후보를 최근 300건에서 통째로 읽고, 점수가 다 0 이면 조회수(인기) 순으로 limit 을 채운 것.
// 합계 점수(시·도 +3)로 거르면 '시·도만 같은 글'이 걸러지지 않으므로, 맞은 항목으로 본다.
const assert = require("node:assert/strict");
const test = require("node:test");
const { lib } = require("./_load-ts.cjs");

const recommend = lib("recommend");
const NOW = new Date("2026-12-15T03:00:00Z");

function cand(over = {}) {
  return {
    slug: "a",
    name: "동작구 친환경 보일러 교체",
    summary: "취약계층 가구 보일러 교체비 60만원",
    category: "주거",
    region: "서울",
    district: "동작구",
    target: "기초생활수급자 등 취약계층",
    applicationEnd: "2026-12-30",
    views: 0,
    createdAt: "2026-12-01",
    ...over,
  };
}

test("relevanceScore — 마감 임박 가산은 관련도에 넣지 않는다", () => {
  const seed = { category: "주거" };
  assert.equal(recommend.relevanceScore(seed, cand({ category: "출산", region: "전북", district: "", applicationEnd: "2026-12-16" })), 0);
  assert.equal(recommend.recommendScore(seed, cand({ category: "출산", region: "전북", district: "", applicationEnd: "2026-12-16" }), NOW), 1);
});

test("relevanceScore — 분야 2 · 지역 3 · 전국 1", () => {
  assert.equal(recommend.relevanceScore({ category: "주거" }, cand({ region: "부산", district: "" })), 2);
  assert.equal(recommend.relevanceScore({ region: "서울" }, cand({ category: "출산" })), 3);
  assert.equal(recommend.relevanceScore({ region: "서울" }, cand({ region: "전국", district: "", category: "출산" })), 1);
});

test("isRelatedCandidate — 분야·시군구·낱말(대상 포함) 중 하나면 관련", () => {
  const seed = { category: "주거", region: "서울", district: "동작구", keywords: ["보일러", "취약계층"] };
  // 분야 일치(전국 글도 포함)
  assert.equal(recommend.isRelatedCandidate(seed, cand({ category: "주거", region: "전국", district: "", name: "주택 개보수", summary: "집수리", target: "" })), true);
  // 시군구 일치
  assert.equal(recommend.isRelatedCandidate(seed, cand({ category: "출산", region: "서울", district: "동작구", name: "동작구 출산축하금", summary: "출생아", target: "" })), true);
  // 낱말(대상에만 있는 낱말)
  assert.equal(
    recommend.isRelatedCandidate({ keywords: ["취약계층"] }, cand({ category: "기타", region: "부산", district: "", name: "주택 개보수", summary: "집수리", target: "취약계층·독거노인" })),
    true,
  );
  // 시·도만 같은 무관한 글 — 이 칸에는 넣지 않는다
  assert.equal(recommend.isRelatedCandidate(seed, cand({ category: "청년", region: "서울", district: "", name: "국민대 AX-Startup 부트캠프", summary: "AI 실무교육 전액 무료", target: "만 19~34세 청년" })), false);
  // 지역도 분야도 다른 글
  assert.equal(recommend.isRelatedCandidate(seed, cand({ category: "출산", region: "전북", district: "전주시", name: "한부모가족 월동비", summary: "난방비", target: "한부모가족" })), false);
});

test("rankRecommendations — relatedOnly 면 무관한 글을 인기·마감과 관계없이 뺀다", () => {
  const seed = { category: "주거", region: "서울", district: "동작구", keywords: ["보일러", "취약계층"] };
  const rows = [
    // 진짜 관련: 분야 2 + 지역 3 + 낱말 2~4
    cand({ slug: "good", name: "서울 저소득 가구 희망의 집수리(도배·장판·보일러)", summary: "취약계층 집수리", region: "서울", district: "", category: "주거" }),
    // 지역만 같은 무관한 글 — 12-14 에 실제로 나갔던 유형
    cand({ slug: "noise1", name: "국민대 AX-Startup 부트캠프 3기", summary: "AI 실무교육 전액 무료", category: "청년", region: "서울", district: "", target: "만 19~34세 청년", views: 900 }),
    // 지역도 분야도 다른 인기 글 — 인기순으로 채워지던 것
    cand({ slug: "noise2", name: "전북 한부모가족 월동비", summary: "난방비", category: "출산", region: "전북", district: "전주시", target: "한부모가족", views: 5000 }),
    cand({ slug: "noise3", name: "청양군 관외 대학생 생활비", summary: "생활비", category: "청년", region: "충남", district: "청양군", target: "관외 대학생", views: 4000 }),
  ];
  const ranked = recommend.rankRecommendations(rows, seed, 4, NOW, true).map((r) => r.slug);
  assert.deepEqual(ranked, ["good"]);

  // 관련 후보가 하나도 없으면 빈 목록 — limit 까지 억지로 채우지 않는다
  const none = recommend.rankRecommendations(rows.slice(1), seed, 4, NOW, true);
  assert.equal(none.length, 0);

  // relatedOnly 를 주지 않으면 예전과 같다(호출부가 명시할 때만 거른다)
  assert.equal(recommend.rankRecommendations(rows, seed, 4, NOW).length, 4);
});
