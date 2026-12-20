import { categoryLabel } from "./constants";

/** 사이트 기본 정보 — URL·이름을 한 곳에서 관리 */
export const SITE_URL = (process.env.NEXT_PUBLIC_URL || "https://gov.mmiinngg.com").replace(/\/$/, "");
export const SITE_NAME = "복지모아";
export const SITE_DESCRIPTION =
  "복지로·정부24·K-Startup 등 여러 곳에 흩어진 출산·육아·청년·주거·창업 정부지원사업을 한곳에 모아 쉽게 정리했어요.";

// 시도 목록은 lib/regions.ts 가 소유한다 (URL 키·DB 표기·순서를 한 곳에서). 기존 import 경로를 위해 재수출
export { SIDO_LIST } from "./regions";

/** 분야별 고정 주소 페이지 (/category/[slug]) — 순서는 메인 아이콘 순서(색) 그대로 */
export interface CategoryPage {
  slug: string;
  /** DB category 값 */
  category: string;
  /** 화면에 보이는 이름 */
  label: string;
  /** 페이지 소개 (해요체) */
  intro: string;
  keywords: string[];
}

export const CATEGORY_PAGES: CategoryPage[] = [
  {
    slug: "youth", category: "청년", label: "청년",
    intro: "만 19~39세 청년이 받을 수 있는 지원을 모았어요. 자격증 응시료, 월세, 취업 준비, 자산 형성처럼 생활 곳곳에 쓰이는 지원을 볼 수 있어요.",
    keywords: ["청년 지원사업", "청년 지원금", "청년 월세 지원", "청년 정책", "청년 정부지원"],
  },
  {
    slug: "housing", category: "주거", label: "주거",
    intro: "집을 구하거나 사는 데 드는 비용을 덜어주는 지원을 모았어요. 월세·전세 지원, 주거급여, 집수리 지원처럼 형편과 지역에 맞는 지원을 볼 수 있어요.",
    keywords: ["주거 지원", "월세 지원", "전세 지원", "주거급여", "주거 정부지원"],
  },
  {
    slug: "birth", category: "출산", label: "출산",
    intro: "임신부터 출산 직후까지 받을 수 있는 지원을 모았어요. 출산 축하금, 산후조리 비용, 임산부 교통비처럼 지역마다 다른 지원도 함께 볼 수 있어요.",
    keywords: ["출산 지원금", "출산 축하금", "임신 지원", "산후조리 지원", "출산 정부지원"],
  },
  {
    slug: "childcare", category: "육아", label: "육아",
    intro: "아이를 키우는 동안 받을 수 있는 지원을 모았어요. 부모급여, 아동수당, 보육료처럼 나이에 따라 달라지는 지원과 지역 육아 지원을 함께 볼 수 있어요.",
    keywords: ["육아 지원금", "부모급여", "아동수당", "보육료 지원", "육아 정부지원"],
  },
  {
    slug: "startup", category: "창업", label: "창업",
    intro: "창업을 준비하거나 막 시작한 분이 받을 수 있는 지원을 모았어요. 사업화 자금, 멘토링, 공간 지원처럼 K-Startup 등 여러 곳에 흩어진 공고를 한곳에서 볼 수 있어요.",
    keywords: ["창업 지원사업", "창업 지원금", "예비창업", "스타트업 지원", "창업 정부지원"],
  },
  {
    slug: "welfare", category: "기타복지", label: categoryLabel("기타복지"),
    intro: "생활이 어려울 때 기댈 수 있는 지원을 모았어요. 법률 상담, 의료비, 장애인·어르신 지원처럼 분야를 딱 나누기 어려운 생활 지원을 볼 수 있어요.",
    keywords: ["복지 지원", "생활 지원금", "장애인 지원", "의료비 지원", "복지 정부지원"],
  },
];

export function categoryPageBySlug(slug: string): CategoryPage | undefined {
  return CATEGORY_PAGES.find((c) => c.slug === slug);
}

export function categoryPageByCategory(category: string): CategoryPage | undefined {
  return CATEGORY_PAGES.find((c) => c.category === category);
}

/** 마크다운 기호(**굵게**, `코드`)를 걷어낸 평문 */
export function plainText(s: string | null | undefined): string {
  return (s ?? "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** 메타 설명용 — 평문화 후 길이 제한 */
export function metaDescription(s: string | null | undefined, max = 150): string {
  const t = plainText(s);
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}

/**
 * 화면에 나란히 적는 항목을 ' · ' 로 잇는다 (2026-12-13).
 *
 * 그냥 `join(" · ")` 하면 390px 같은 좁은 폭에서 구분점만 다음 줄 맨 앞에 흘로 남았다
 * (목록 카드의 "지역 · 분야"·상세의 "출처 · 담당"). 구분점 앞을 줄바꿈 없는 공백으로 묶어
 * 구분점은 앞 항목과 함께 줄을 마치고, 다음 항목이 새 줄에서 시작하게 한다.
 */
export function dotJoin(parts: (string | null | undefined | false)[]): string {
  return parts.filter((p): p is string => !!p && String(p).trim() !== "").join("\u00a0· ");
}

/**
 * 운영자 정보 — 소개·문의·개인정보처리방침·약관이 함께 쓴다.
 * 배포 환경변수로 채운다. 비어 있으면 화면에 "준비 중"으로 보인다.
 */
export const OPERATOR = {
  /** 운영자 이름 또는 상호 */
  name: process.env.NEXT_PUBLIC_OPERATOR_NAME || "evan",
  /** 문의·개인정보 보호책임자 연락 이메일 */
  email: process.env.NEXT_PUBLIC_CONTACT_EMAIL || "",
};

/** 신뢰 페이지 4종 — 푸터·사이트맵이 같은 목록을 쓴다 */
export const TRUST_PAGES = [
  { href: "/about", label: "서비스 소개" },
  { href: "/contact", label: "문의·오류 신고" },
  { href: "/terms", label: "이용약관" },
  { href: "/privacy", label: "개인정보처리방침" },
] as const;

/** 방침·약관 시행일 — 내용을 바꾸면 함께 고친다 */
export const POLICY_EFFECTIVE_DATE = "2026-11-24";

/** 생활 계산기 주소 — 사이트맵·내부 링크가 같은 목록을 쓴다 */
export const CALCULATOR_SLUGS = [
  "severance",
  "unemployment",
  "apartment",
  "health-insurance",
  "parental-leave",
  "welfare",
  "earned-income",
  "basic-pension",
  "jeonse-loan",
  "salary",
  "weekly-holiday-pay",
  "year-end-tax",
] as const;
