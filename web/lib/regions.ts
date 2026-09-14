/**
 * 시도 표기 정규화
 *
 * 수집 소스마다 "서울" / "서울특별시"가 섞여 들어오므로 양쪽을 모두 다룹니다.
 * (근본 해결은 01_collect 단계에서 정규화하는 것)
 */

/** UI·URL에서 쓰는 약칭 → DB에 실제로 들어있을 수 있는 표기들 */
export const SIDO_ALIASES: Record<string, string[]> = {
  서울: ["서울", "서울특별시"],
  인천: ["인천", "인천광역시"],
  경기: ["경기", "경기도"],
  강원: ["강원", "강원도", "강원특별자치도"],
  충북: ["충북", "충청북도"],
  충남: ["충남", "충청남도"],
  세종: ["세종", "세종특별자치시"],
  대전: ["대전", "대전광역시"],
  경북: ["경북", "경상북도"],
  대구: ["대구", "대구광역시"],
  울산: ["울산", "울산광역시"],
  부산: ["부산", "부산광역시"],
  경남: ["경남", "경상남도"],
  전북: ["전북", "전라북도", "전북특별자치도"],
  광주: ["광주", "광주광역시"],
  전남: ["전남", "전라남도"],
  제주도: ["제주도", "제주특별자치도", "제주"],
};

export const VALID_REGIONS = new Set(Object.keys(SIDO_ALIASES));

/** DB 원본 표기 → 약칭. 알 수 없는 값이면 null */
export function normalizeSido(raw: string): string | null {
  if (!raw) return null;
  if (VALID_REGIONS.has(raw)) return raw;
  for (const [short, aliases] of Object.entries(SIDO_ALIASES)) {
    if (aliases.includes(raw)) return short;
  }
  return null;
}

/** Explicit national records plus province-wide and selected district records. */
export function regionalScope(region: string, district: string): string | null {
  const aliases = SIDO_ALIASES[region];
  if (!aliases) return null;
  const province = `region.in.(${aliases.join(",")})`;
  const safeDistrict = /^[가-힣a-zA-Z0-9\s]{1,40}$/.test(district) ? district : "";
  return safeDistrict
    ? `region.eq.전국,and(${province},or(district.eq.${safeDistrict},district.is.null,district.eq.,district.eq.전체))`
    : `region.eq.전국,${province}`;
}
