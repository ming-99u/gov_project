/**
 * 공통 상수 (카테고리, 색상 등)
 * 여러 컴포넌트/API에서 중복 정의되던 값들을 한 곳에서 관리
 */

export const CATEGORIES = ["출산", "육아", "청년", "주거", "창업", "기타복지"] as const;

export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_COLORS: Record<string, string> = {
  출산: "#C0506A",
  육아: "#5A8A5A",
  청년: "#4A7A9A",
  주거: "#C49030",
  창업: "#7A4A80",
  기타복지: "#7A6050",
};

/** 전체 포함 카테고리 목록 (UI 탭용) */
export const ALL_CATEGORIES = [
  { name: "전체",    icon: "✦",  color: "#8B5E3C" },
  { name: "출산",    icon: "👶", color: CATEGORY_COLORS["출산"] },
  { name: "육아",    icon: "🧒", color: CATEGORY_COLORS["육아"] },
  { name: "청년",    icon: "🎓", color: CATEGORY_COLORS["청년"] },
  { name: "주거",    icon: "🏠", color: CATEGORY_COLORS["주거"] },
  { name: "창업",    icon: "💼", color: CATEGORY_COLORS["창업"] },
  { name: "기타복지", icon: "❤️", color: CATEGORY_COLORS["기타복지"] },
] as const;

/** 날짜 형식 검사 정규식 (컴포넌트마다 새로 컴파일되지 않도록 모듈 레벨에 선언) */
export const DATE_FORMAT_REGEX = /^\d{4}-\d{2}-\d{2}$/;
