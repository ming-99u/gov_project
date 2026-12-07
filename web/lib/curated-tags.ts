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

// ── 낱말 단서 (관련 지원사업 고르기) ─────────────────────────────
// 분야(category)만으로는 '기타복지' 같은 넓은 칸에 온갖 사업이 섞여 관련도가 떨어진다.
// 페이지마다 실제로 걸리는 낱말을 적어 두고, programs 의 이름·요약에서 그 낱말을 찾는다.
// (예: 전세대출 비교 → 버팀목전세자금대출처럼 DB 에 전국 사업으로 들어 있는 것)

/** 제도 비교 페이지가 걸리는 낱말 */
export const COMPARE_MATCH_KEYWORDS: Record<string, string[]> = {
  "jeonse-loan": ["전세", "보증금", "버팀목", "디딤돌", "전월세", "월세", "임대"],
  "unemployment-vs-national": ["실업", "구직", "고용", "취업", "퇴직", "생계"],
  "parental-vs-child-allowance": ["육아휴직", "아동수당", "부모급여", "양육", "보육", "출산"],
  "didimdol-vs-jeonse-loan": ["디딤돌", "주택구입", "내집마련", "전세", "버팀목", "보증금"],
  "basic-pension-vs-national": ["기초연금", "국민연금", "노령연금", "연금", "어르신"],
};

/** 상황별 가이드가 걸리는 낱말 */
export const GUIDE_MATCH_KEYWORDS: Record<string, string[]> = {
  "newlywed-pregnancy": ["난임", "임신", "출산", "신혼", "배우자"],
  "after-quitting": ["실업", "구직", "퇴직", "퇴사", "고용", "생계"],
  "jeonse-home": ["전세", "보증금", "버팀목", "디딤돌", "청약", "임대"],
  "single-youth": ["청년", "1인가구", "월세", "주거", "취업"],
  childcare: ["육아", "보육", "아동", "어린이집", "부모급여", "양육"],
};

/** 비교 페이지 낱말 — 없으면 빈 배열 (분야 조회만 쓴다) */
export function compareMatchKeywords(slug: string): string[] {
  return COMPARE_MATCH_KEYWORDS[slug] ?? [];
}

/** 가이드 낱말 — 없으면 빈 배열 (분야 조회만 쓴다) */
export function guideMatchKeywords(slug: string): string[] {
  return GUIDE_MATCH_KEYWORDS[slug] ?? [];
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
