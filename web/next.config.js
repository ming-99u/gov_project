/** @type {import('next').NextConfig} */

/**
 * 모든 응답에 붙는 보안 헤더.
 *  - X-Frame-Options: DENY — 다른 사이트가 우리 화면을 iframe 에 넣어 클릭을 가로채지 못하게(클릭재킹)
 *  - X-Content-Type-Options: nosniff — 브라우저가 Content-Type 을 무시하고 파일을 해석하지 않게
 *  - Referrer-Policy — 바깥으로 나갈 때 경로·검색어는 빼고 출처만 알려 준다
 *  - Permissions-Policy — 이 사이트가 쓰지 않는 기기 기능(카메라·마이크·위치 등)은 끈다
 *  - Strict-Transport-Security — 한 번 HTTPS 로 온 브라우저는 계속 HTTPS 로만
 */
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
];

/**
 * 개인화 화면·개인 데이터 API 는 **어디에도 저장하지 않는다.**
 * 브라우저 캐시·중간 프록시가 남기면, 같은 기기를 다음에 쓰는 사람이 앞사람의 찜·조건·이메일을 본다.
 */
const noStore = [{ key: "Cache-Control", value: "private, no-store, max-age=0, must-revalidate" }];

/**
 * 공개 읽기 API 의 CORS — 허용 출처는 요청 Origin 을 보고 응답 코드(lib/api-guard.ts)가 정한다.
 * 여기서는 프리플라이트에 필요한 메서드·헤더만 알려 준다. `Access-Control-Allow-Origin: *` 는
 * 어느 사이트든 목록 JSON 을 읽어 갈 수 있어 2026-12-03 에 걷어냈다.
 */
const publicCors = [
  { key: "Access-Control-Allow-Methods", value: "GET,OPTIONS" },
  { key: "Access-Control-Allow-Headers", value: "Content-Type" },
];

const PERSONAL_PATHS = [
  "/mypage",
  "/mypage/:path*",
  "/me",
  "/me/:path*",
  "/admin",
  "/admin/:path*",
];

const PERSONAL_APIS = [
  "/api/notify-prefs",
  "/api/profile",
  "/api/bookmarks",
  "/api/push/:path*",
  "/api/account",
  "/api/match",
];

/**
 * 옛 전체 시·도명 주소 → 정규화된 약칭 주소.
 *
 * /region/제주 같은 약칭이 정식 주소인데(lib/regions.ts 의 SIDO_LIST), 예전 화면·검색 결과·DB 표기에서
 * /region/제주도 · /region/서울특별시 로 들어오면 페이지가 404 였다. 시도 이름만 보고 301 로 옮긴다.
 * 쿼리(?cat= 등)는 Next 가 그대로 붙여 준다.
 */
const SIDO_LEGACY_PATHS = {
  서울특별시: "서울",
  부산광역시: "부산",
  대구광역시: "대구",
  인천광역시: "인천",
  광주광역시: "광주",
  대전광역시: "대전",
  울산광역시: "울산",
  세종특별자치시: "세종",
  경기도: "경기",
  강원도: "강원",
  강원특별자치도: "강원",
  충청북도: "충북",
  충청남도: "충남",
  전라북도: "전북",
  전북특별자치도: "전북",
  전라남도: "전남",
  경상북도: "경북",
  경상남도: "경남",
  제주도: "제주",
  제주특별자치도: "제주",
};

/** 옛 표기 주소 → 약칭 주소 (301 영구 이동)
 * source 는 반드시 **URL 인코딩한 모양**으로 적는다 — Next 는 들어온 경로의 인코딩된 값과 맞춘다.
 * (/region/제주도 로 적으면 인코딩된 요청 %EC%A0%9C%EC%A3%BC%EB%8F%84 와 맞지 않아 404 가 그대로 난다)
 */
const regionRedirects = Object.entries(SIDO_LEGACY_PATHS).map(([from, to]) => ({
  source: `/region/${encodeURIComponent(from)}`,
  destination: `/region/${encodeURIComponent(to)}`,
  statusCode: 301,
}));

/**
 * 같은 제도를 두 번 공개한 글 → 대표 글 (301 영구 이동). 데이터는 lib/merged-duplicates.json.
 *
 * 화면에서는 중복 글을 내리고(lib/duplicates.ts), 이미 색인·공유·인용된 주소는 404 가 아니라
 * 대표 글로 보내야 검색 순위와 AI 답변 링크가 살아 있다 (2026-12-10 점검).
 */
// next.config.js 는 CommonJS 라 JSON 을 require 로 읽는다 — 웹 코드(lib/duplicates.ts)와 같은 데이터 파일이다.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const mergeRedirects = (require("./lib/merged-duplicates.json").entries ?? []).map((d) => ({
  source: `/post/${encodeURIComponent(d.slug)}`,
  destination: `/post/${encodeURIComponent(d.into)}`,
  statusCode: 301,
}));

/**
 * AI 에이전트·외부 링크가 흔히 추측하는 검색 주소 — 우리 화면의 검색은 `/?q=` 다.
 * `/search?q=…` 로 들어오면 404 대신 홈 검색 결과로 보낸다(쿼리는 Next 가 그대로 붙인다).
 */
const searchRedirects = [
  { source: "/search", destination: "/", statusCode: 301 },
];

/**
 * `/llms-full.txt` 분할 (2026-12-22) — 공개 글을 300건씩 나눈 `/llms-full-1.txt` … 를 `/api/llms-full/1` … 로 잇는다.
 * Next App Router 는 폴더 이름 일부만 동적인 (`llms-full-[n].txt`) 경로를 만들 수 없어 rewrite 로 붙인다.
 * 20개 파일 = 6,000건까지 — 넘으면 이 숫자를 늘린다(lib/llms-full.ts LLMS_FULL_PAGE_SIZE 300 기준).
 */
const llmsFullRewrites = Array.from({ length: 20 }, (_, i) => ({
  source: `/llms-full-${i + 1}.txt`,
  destination: `/api/llms-full/${i + 1}`,
}));

const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // 서버가 Next.js 라는 사실을 헤더로 알리지 않는다 (버전별 취약점 스캔의 실마리)
  poweredByHeader: false,
  // 외부 이미지 허용 도메인 (Next 16: images.domains 제거 → remotePatterns)
  images: {
    remotePatterns: [{ protocol: "https", hostname: "lh3.googleusercontent.com" }],
  },
  // 환경변수 (클라이언트 노출 허용)
  env: {
    NEXT_PUBLIC_URL: process.env.NEXT_PUBLIC_URL,
    NEXT_PUBLIC_ADSENSE_ID: process.env.NEXT_PUBLIC_ADSENSE_ID,
    NEXT_PUBLIC_OPERATOR_NAME: process.env.NEXT_PUBLIC_OPERATOR_NAME,
    NEXT_PUBLIC_CONTACT_EMAIL: process.env.NEXT_PUBLIC_CONTACT_EMAIL,
    NEXT_PUBLIC_GA_ID: process.env.NEXT_PUBLIC_GA_ID,
  },
  // vercel.json 에 있던 것 — Cloudflare 에서도 같게 돌도록 Next 설정으로 옮김
  async rewrites() {
    return [
      { source: "/sitemap.xml", destination: "/api/sitemap" },
      ...llmsFullRewrites,
    ];
  },
  // 예전에 퍼진 글별 공유 이미지 주소는 기본 이미지로 · 옛 시·도 전체명 지역 주소는 약칭으로
  // 합친 중복 글은 대표 글로 · /search 는 홈 검색(?q=)으로
  async redirects() {
    return [
      { source: "/og", destination: "/og-default.png", permanent: true },
      ...regionRedirects,
      ...mergeRedirects,
      ...searchRedirects,
    ];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/api/:route(programs|stats|post|sitemap)/:path*", headers: publicCors },
      ...[...PERSONAL_PATHS, ...PERSONAL_APIS].map((source) => ({ source, headers: noStore })),
    ];
  },
};

module.exports = nextConfig;
