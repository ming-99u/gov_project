/** 사이트 기본 정보 — URL·이름을 한 곳에서 관리 */
export const SITE_URL = (process.env.NEXT_PUBLIC_URL || "https://gov.mmiinngg.com").replace(/\/$/, "");
export const SITE_NAME = "복지알리미";
export const SITE_DESCRIPTION =
  "복지로·정부24·K-Startup 등 여러 곳에 흩어진 출산·육아·청년·주거·창업 정부지원사업을 한곳에 모아 쉽게 정리했어요.";

export const SIDO_LIST = [
  "서울", "경기", "부산", "인천", "대구", "광주", "대전",
  "울산", "세종", "강원", "충북", "충남", "전북", "전남",
  "경북", "경남", "제주",
];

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
