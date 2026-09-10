/**
 * 광고 노출 정책 — 한 곳에서 정한다
 *
 * 광고는 수익원이지만, 광고 때문에 사이트를 꺼리면 노출 자체가 사라진다.
 * 그래서 "몇 개를 넣느냐"보다 "어디에 넣느냐"로 접근한다.
 *
 * 원칙
 *  1. 사용자가 과업 중일 때는 넣지 않는다.
 *     로그인·가입·조건 입력은 광고를 볼 상태가 아니다. 여기서 이탈하면
 *     그 사용자가 앞으로 만들 모든 노출을 잃는다.
 *  2. 신뢰가 걸린 화면은 비운다.
 *     자격 판정 결과 옆의 광고는 결과 자체를 광고처럼 보이게 만든다.
 *  3. 체류가 긴 읽기 화면에 집중한다.
 *     블로그 상세는 체류시간과 검색 유입이 가장 길어 조회당 수익이 높다.
 *     같은 광고 수라면 목록보다 본문에 두는 편이 수익·경험 모두 낫다.
 */

export type AdSurface =
  | "in-article"  // 본문 중간 — 읽기 흐름의 자연스러운 쉼표
  | "grid"        // 목록 카드 사이
  | "side"        // 데스크탑 좌우 고정
  | "footer";     // 페이지 하단 배너

const NONE: AdSurface[] = [];

/** 경로에 허용되는 광고 지면 */
export function allowedSurfaces(pathname: string): AdSurface[] {
  // ── 광고 없음 ──────────────────────────────────────────
  // 인증: 가입 마찰을 늘릴 이유가 없다
  if (pathname.startsWith("/auth")) return NONE;
  // 조건 입력·자격 결과: 개인정보를 넣은 직후이고 판정 신뢰가 걸려 있다
  if (pathname === "/me" || pathname.startsWith("/me/")) return NONE;
  // 계정 설정
  if (pathname.startsWith("/mypage")) return NONE;

  // ── 읽기 화면 — 주력 지면 ──────────────────────────────
  if (pathname.startsWith("/post/")) return ["in-article", "side", "footer"];

  // ── 계산기 ────────────────────────────────────────────
  // 허브는 목록이라 하단만, 개별 계산기는 입력 중이라 하단만
  if (pathname.startsWith("/calculator")) return ["footer"];

  // ── 목록 ──────────────────────────────────────────────
  if (pathname === "/" || pathname.startsWith("/region/")) {
    return ["grid", "side", "footer"];
  }

  return ["footer"];
}

export function isAllowed(pathname: string, surface: AdSurface): boolean {
  return allowedSurfaces(pathname).includes(surface);
}

/**
 * 목록에서 광고를 끼울 위치인지.
 * 첫 화면(3~6장)은 비워둔다 — 목록을 보러 온 사람에게 첫인상이 광고면 안 된다.
 */
export function shouldInsertGridAd(index: number, isMobile: boolean): boolean {
  const every = isMobile ? 6 : 12;
  const skipFirst = isMobile ? 5 : 11;
  return index > skipFirst && (index + 1) % every === 0;
}
