/**
 * 시도 표기 — 키·표시 순서·DB 표기 변형을 한 곳에서 관리한다.
 *
 * 키(약칭)는 URL(/region/제주)·화면·프로필 저장값에 쓰고, DB `programs.region` 에는
 * 수집 출처마다 "서울" / "서울특별시" / "제주도" 처럼 다른 표기가 섞여 있으므로 aliases 로 전부 받는다.
 * 이전에는 제주만 키가 "제주도" 여서 URL 의 "제주" 로 조회하면 0건이 나왔다 — 키는 반드시 URL 과 같은 약칭.
 *
 * DB 를 조회할 때는 `SIDO_ALIASES[x]` 를 직접 읽지 말고 `sidoAliases(x)` 를 쓴다 (어떤 표기로 들어와도 정규화).
 */

/** 약칭 → DB 에 실제로 들어있을 수 있는 표기들 (첫 항목이 약칭) */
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
  제주: ["제주", "제주도", "제주특별자치도"],
};

export const VALID_REGIONS = new Set(Object.keys(SIDO_ALIASES));

/** 화면·URL 에 보이는 순서 (수도권 → 광역시 → 도 → 제주). 값은 SIDO_ALIASES 의 키와 같다 */
export const SIDO_LIST: string[] = [
  "서울", "경기", "부산", "인천", "대구", "광주", "대전",
  "울산", "세종", "강원", "충북", "충남", "전북", "전남",
  "경북", "경남", "제주",
];

/** DB 원본 표기·URL 값 → 약칭. 알 수 없는 값이면 null */
export function normalizeSido(raw: string): string | null {
  if (!raw) return null;
  if (VALID_REGIONS.has(raw)) return raw;
  for (const [short, aliases] of Object.entries(SIDO_ALIASES)) {
    if (aliases.includes(raw)) return short;
  }
  return null;
}

/** DB 조회용 — 어떤 표기로 들어와도 그 시도의 모든 표기를 돌려준다. 모르는 값이면 그 값 하나 */
export function sidoAliases(raw: string): string[] {
  const key = normalizeSido(raw);
  return key ? SIDO_ALIASES[key] : [raw];
}

/** Explicit national records plus province-wide and selected district records. */
export function regionalScope(region: string, district: string): string | null {
  const key = normalizeSido(region);
  if (!key) return null;
  const province = `region.in.(${SIDO_ALIASES[key].join(",")})`;
  const safeDistrict = /^[가-힣a-zA-Z0-9\s]{1,40}$/.test(district) ? district : "";
  return safeDistrict
    ? `region.eq.전국,and(${province},or(district.eq.${safeDistrict},district.is.null,district.eq.,district.eq.전체))`
    : `region.eq.전국,${province}`;
}
