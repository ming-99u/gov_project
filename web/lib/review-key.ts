/**
 * 웹 후기 글을 사업 상세의 후기 카드와 이어 주는 내부 키.
 *
 * 파이프라인(`mcp/gov_data/core/pipeline.py` 의 `review_source_key`)이 **원문 주소 sha1 앞 16자**로
 * `source_key` 를 만들고, 그 값이 게시판 글(`community_posts.source_key`, migration 032)에 들어 있다.
 * 상세 페이지가 같은 값을 계산해 "직접 신청해 본 사람들 이야기" 카드를 그 글(`/community/[id]`)로 보낸다.
 * 규칙이 한쪽만 바뀌면 카드가 조용히 링크를 잃으므로 `tests/review-card-link.test.cjs` 가 두 곳을 견준다.
 *
 * 화면으로 나가지 않는 값이다 — 주소는 `href` 에만 쓰고 source_key 자체는 내보내지 않는다.
 */
import { createHash } from "node:crypto";

/** 원문 주소 → source_key (파이프라인과 같은 규칙: 앞뒤 공백 제거 후 sha1, 앞 16자) */
export function reviewSourceKey(url: string): string {
  return createHash("sha1").update(String(url ?? "").trim(), "utf8").digest("hex").slice(0, 16);
}

/**
 * 후기 목록 + (source_key → 글 id) → { 후기 주소: 게시판 글 주소 }.
 * 글이 아직 없는 후기(032 이전 글·키가 안 맞는 옛 글)는 빠진다 — 그 카드는 링크 없이 지금처럼 보인다.
 */
export function reviewHrefs(reviews: { url: string }[], idByKey: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const review of reviews) {
    const id = idByKey[reviewSourceKey(review.url)];
    if (id) out[review.url] = `/community/${id}`;
  }
  return out;
}
