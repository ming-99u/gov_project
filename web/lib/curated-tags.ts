/**
 * 가이드·비교에 **어떤 분야가 걸리는지** — 정적 데이터에서 뽑아낸다 (DB 미연결 시 fallback + 시드 기본값).
 *
 * - 가이드: programs 의 /category/<slug> 링크 → DB category
 * - 비교:    calculators 의 /calculator/<slug> → 분야(제도 성격에서 짐작)
 *
 * DB(curated_pages.category_tags)에 값이 있으면 그쪽이 우선이다. 이 파일은 DB·네트워크를 모르는 순수 모듈이라
 * 웹·시드 생성 스크립트(tools/export_curated_seed.mjs)가 함께 쓴다.
 */
import { CATEGORY_PAGES } from "./site";

/** 분야 슬러그(/category/childcare) → DB category(육아) */
export const CATEGORY_BY_SLUG: Map<string, string> = new Map(CATEGORY_PAGES.map((c) => [c.slug, c.category]));

/** 계산기 주소(/calculator/jeonse-loan)로 분야를 짐작한다 — 정적 비교에는 분야 표시가 따로 없어서 */
export const CATEGORY_BY_CALCULATOR: Record<string, string> = {
  "jeonse-loan": "주거",
  apartment: "주거",
  "parental-leave": "육아",
  welfare: "기타복지",
  "earned-income": "기타복지",
  unemployment: "기타복지",
  severance: "기타복지",
  "health-insurance": "기타복지",
  "basic-pension": "기타복지",
};

export function uniqTags(values: string[]): string[] {
  return Array.from(new Set(values.filter(Boolean)));
}

/** 가이드의 분야 링크(/category/<slug>)에서 연결 분야를 뽑는다 */
export function guideCategoryTags(guide: {
  programs?: { href: string }[];
  calculators?: { href: string }[];
}): string[] {
  const out: string[] = [];
  for (const p of guide.programs ?? []) {
    const m = /^\/category\/([a-z-]+)/.exec(p.href);
    if (m) out.push(CATEGORY_BY_SLUG.get(m[1]) ?? "");
  }
  return uniqTags(out);
}

/** 비교 페이지의 계산기·제도 링크에서 연결 분야를 뽑는다 */
export function compareCategoryTags(page: {
  calculators?: { href: string }[];
  a?: { href: string };
  b?: { href: string };
}): string[] {
  const out: string[] = [];
  for (const c of page.calculators ?? []) {
    const m = /^\/calculator\/([a-z-]+)/.exec(c.href);
    if (m) out.push(CATEGORY_BY_CALCULATOR[m[1]] ?? "");
  }
  return uniqTags(out);
}
