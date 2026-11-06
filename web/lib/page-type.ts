/**
 * 페이지 유형 — 수익 측정 단위.
 * GA4 의 page_type 값과 애드센스 URL 채널(docs/measurement.md)이 같은 구분을 쓴다.
 */
export type PageType =
  | "home"
  | "detail"
  | "calculator"
  | "category"
  | "region"
  | "sigungu"
  | "latest"
  | "glossary"
  | "trust"
  | "account"
  | "other";

export function pageType(pathname: string): PageType {
  if (pathname === "/") return "home";
  if (pathname.startsWith("/post/")) return "detail";
  if (pathname.startsWith("/calculator")) return "calculator";
  if (pathname.startsWith("/category/")) return "category";
  if (/^\/region\/[^/]+\/[^/]+/.test(pathname)) return "sigungu";
  if (pathname.startsWith("/region/")) return "region";
  if (pathname === "/latest") return "latest";
  if (pathname === "/glossary") return "glossary";
  if (["/about", "/contact", "/terms", "/privacy"].includes(pathname)) return "trust";
  if (/^\/(me|mypage|auth|ask|admin)(\/|$)/.test(pathname)) return "account";
  return "other";
}
