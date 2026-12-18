/**
 * 분야 이름 → 분야 페이지 주소(`/category/<slug>`) — **Worker(edge-cache-rules.mjs)가 쓰는 사본**.
 *
 * 왜 사본인가: Worker 진입점(edge-cache.mjs)은 .mjs 라 lib/site.ts(TS)를 그대로 읽지 못한다. 값이 여섯 개뿐이라
 * 사본을 두고, lib/site.ts 의 CATEGORY_PAGES 와 어긋나지 않는지 테스트(tests/cpu-1218.test.cjs)가 지킨다.
 * 분야를 더하거나 슬러그를 바꾸면 두 곳을 같이 고친다.
 */
export const SIDO_CATEGORY_SLUGS = {
  청년: "youth",
  주거: "housing",
  출산: "birth",
  육아: "childcare",
  창업: "startup",
  기타복지: "welfare",
};
