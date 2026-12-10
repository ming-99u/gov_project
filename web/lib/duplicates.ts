/**
 * 같은 제도를 출처만 달리해 두 번 공개한 글 — 한 글만 보여 준다 (2026-12-10 점검).
 *
 * 왜 코드에 두나: DB 쓰기·수집 없이 화면만 고칠 수 있고, 대표 글을 사람이 근거와 함께 고른다.
 * 데이터(어느 글이 어느 글과 같은 제도인가)는 lib/merged-duplicates.json 에 있다 — next.config.js
 * (CJS)도 같은 파일을 읽어 301 리다이렉트를 만든다.
 *
 * 지키는 것
 *  1) 대표 글이 아니면 목록·검색·사이트맵·추천·llms.txt 에 나오지 않는다 (isMergedDuplicateSlug)
 *  2) 이미 색인·공유된 주소는 404 가 아니라 대표 글 주소로 301 된다 (next.config.js redirects)
 *  3) 대표 글은 그대로 공개 — 화면에서 사라지는 글은 중복 쪽뿐이다
 */
import data from "./merged-duplicates.json";

export interface MergedDuplicate {
  /** 화면에서 내리는 글의 slug (주소는 살아 있어야 한다) */
  slug: string;
  /** 대표 글의 slug — 이 주소로 301 */
  into: string;
  /** 출처 표기 (보고·점검용) */
  source?: string;
  /** 왜 중복으로 봤는가 */
  reason?: string;
  /** 왜 이쪽을 대표로 남겼는가 */
  keptBecause?: string;
}

export const MERGED_DUPLICATES: MergedDuplicate[] = (data.entries ?? []) as MergedDuplicate[];

/** 화면에서 내린 글의 slug — 301 대상 */
const MERGED_SLUGS = new Set(MERGED_DUPLICATES.map((d) => d.slug));

/** 중복이라 화면에서 내린 글인가 */
export function isMergedDuplicateSlug(slug?: string | null): boolean {
  return !!slug && MERGED_SLUGS.has(slug);
}

/** 이 글의 대표 글 slug — 중복이 아니면 undefined */
export function mergedIntoSlug(slug?: string | null): string | undefined {
  return MERGED_DUPLICATES.find((d) => d.slug === slug)?.into;
}

/** 행 목록에서 중복 글을 뺀다 — 화면에 내보내는 목록은 모두 이 함수를 지난다 */
export function withoutMergedDuplicates<T extends { slug?: string | null }>(rows: T[]): T[] {
  if (MERGED_SLUGS.size === 0) return rows;
  return rows.filter((r) => !isMergedDuplicateSlug(r.slug));
}
