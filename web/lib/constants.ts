/**
 * 공통 상수 (카테고리, 색상 등)
 */

export const CATEGORIES = ["출산", "육아", "청년", "주거", "창업", "기타복지"] as const;

export type Category = (typeof CATEGORIES)[number];

/** DB 값과 화면 이름이 다른 분류 — 표시명은 여기서만 바꾼다 (탭·카드·상세·분류 페이지가 모두 이걸 쓴다) */
export const CATEGORY_LABELS: Record<string, string> = { 기타복지: "생활·복지" };

/** 분류의 화면 표시명. 모르는 값은 그대로 */
export function categoryLabel(category: string | null | undefined): string {
  return category ? (CATEGORY_LABELS[category] ?? category) : "";
}

/** 웜 뉴트럴 배경 위에서 명도가 고르게 읽히도록 맞춘 카테고리 색 */
export const CATEGORY_COLORS: Record<string, string> = {
  출산:     "#B84A63",
  육아:     "#4A8757",
  청년:     "#3B7392",
  주거:     "#B07B1E",
  창업:     "#75478C",
  기타복지: "#7A6656",
};

/** 전체 포함 카테고리 목록 (UI 탭용) */
export const ALL_CATEGORIES = [
  { name: "전체",     color: "#6B655D" },
  { name: "출산",     color: CATEGORY_COLORS["출산"] },
  { name: "육아",     color: CATEGORY_COLORS["육아"] },
  { name: "청년",     color: CATEGORY_COLORS["청년"] },
  { name: "주거",     color: CATEGORY_COLORS["주거"] },
  { name: "창업",     color: CATEGORY_COLORS["창업"] },
  { name: "기타복지", color: CATEGORY_COLORS["기타복지"] },
] as const;

/** 날짜 형식 검사 정규식 */
export const DATE_FORMAT_REGEX = /^\d{4}-\d{2}-\d{2}$/;
