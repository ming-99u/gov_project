import type { Metadata } from "next";
import "./globals.css";
import AstryxProviders from "@/components/AstryxProviders";
import { Link as AxLink } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { Heading } from "@astryxdesign/core/Heading";
import { SessionProvider } from "next-auth/react";
import BookmarkProvider from "@/components/BookmarkProvider";
import RouteTracker from "@/components/RouteTracker";
import NavBar from "@/components/NavBar";
import LeftRailAd from "@/components/LeftRailAd";
import SiteFloatingNav from "@/components/SiteFloatingNav";
import NotOfficialNotice from "@/components/NotOfficialNotice";
import { MoaSeriesFooter } from "@/components/MoaSeries";
import { nextYearInfo } from "@/lib/next-year";
import Analytics from "@/components/Analytics";
import AdSenseScript from "@/components/AdSenseScript";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL, CATEGORY_PAGES, TRUST_PAGES } from "@/lib/site";
import { footerRegions } from "@/lib/footer-regions";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "복지모아 — 흩어진 정부지원사업을 한곳에",
    template: "%s | 복지모아",
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  // canonical 은 여기 두지 않는다 — 레이아웃 값은 자기 canonical 이 없는 모든 하위 페이지(404 포함)로 내려가
  // 그 페이지들이 "홈을 가리키는 대체 페이지"로 색인에서 빠졌다(2026-12-12 서치콘솔). 홈은 app/page.tsx 가 정한다.
  alternates: { types: { "application/rss+xml": [{ url: "/rss.xml", title: "복지모아 새 지원사업" }] } },
  openGraph: {
    type: "website",
    locale: "ko_KR",
    siteName: SITE_NAME,
    url: SITE_URL,
    images: [{ url: "/og-default.png", width: 1200, height: 630, alt: "복지모아" }],
  },
  twitter: { card: "summary_large_image" },
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/favicon.ico", sizes: "32x32 16x16" }], shortcut: "/favicon.ico", apple: "/apple-icon.png" },
  // 검색엔진 소유 확인 — 값은 배포 환경변수 (네이버 서치어드바이저 / 구글 서치콘솔). DNS 로 인증했다면 비워 둬도 된다
  verification: {
    ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION && { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION }),
    // 네이버 값은 공개돼도 무해한 소유확인 토큰이라 기본값을 박아 둔다(배포 환경변수가 있으면 그 값이 우선)
    other: { "naver-site-verification": process.env.NEXT_PUBLIC_NAVER_SITE_VERIFICATION || "ac3d0b7ac3b6858261fecebbf46f2695b303856a" },
  },
};

/** 사이트 전체 구조화 데이터 — 검색·AI 검색이 사이트 정체를 파악하도록 */
const SITE_JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}#org`,
      name: SITE_NAME,
      url: SITE_URL,
      logo: `${SITE_URL}/apple-icon.png`,
      description: SITE_DESCRIPTION,
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}#website`,
      name: SITE_NAME,
      url: SITE_URL,
      inLanguage: "ko-KR",
      publisher: { "@id": `${SITE_URL}#org` },
      potentialAction: {
        "@type": "SearchAction",
        target: `${SITE_URL}/?q={search_term_string}`,
        "query-input": "required name=search_term_string",
      },
    },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const adsenseId = process.env.NEXT_PUBLIC_ADSENSE_ID;
  // 바닥글 지역 링크 — 글이 있는 시도만 (글 많은 순, 최대 8곳). 예전엔 고정 8곳이라 경기·부산·광주처럼 0건인 빈 페이지로 보냈다.
  //
  // 2026-12-18: 여기서 getProgramStats() 로 공개 글 747건을 조회·집계하던 것을 걷었다. 레이아웃은 **모든 페이지**가
  // 거치는 자리라, 요청 중에 다시 그리는 렌더(배포 뒤 캐시 미스·새 글 상세 프리페치)마다 그 조회가 얹혀
  // Workers 무료 CPU 10ms 를 넘겼다(하루 503 188건). 값은 배포 전에 뽑아 둔 JSON(lib/footer-regions.json)만 읽는다.
  // 레이아웃이 다시 async 가 되어 DB 를 부르면 그 503 이 그대로 돌아온다 — tests/cpu-1218.test.cjs 가 지킨다.
  const regions = footerRegions();
  // GA 는 운영 배포에서만 — 미리보기·로컬 방문이 통계에 섞이지 않게 (로컬 확인: web/.env.local 에 GA_DEBUG=1)
  // Vercel: 운영 배포만. Cloudflare: VERCEL_ENV 가 없고, GA ID 는 운영 빌드에만 넣는다(make env-cf PROD=1). next dev 는 끔
  const vercelEnv = process.env.VERCEL_ENV;
  const gaOn = vercelEnv ? vercelEnv === "production" : process.env.NODE_ENV === "production";
  const gaId = gaOn || process.env.GA_DEBUG === "1" ? process.env.NEXT_PUBLIC_GA_ID : undefined;

  return (
    <html lang="ko" suppressHydrationWarning>
      <head suppressHydrationWarning>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(SITE_JSON_LD) }} />
        {/* Pretendard — 가변 글꼴(동적 서브셋). CSS @import 대신 link 로 싣는다 */}
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
      </head>
      <body className="bg-[var(--bg)] text-[var(--text)] antialiased" suppressHydrationWarning>
        {/* 로그인 정보는 페이지가 열린 뒤 브라우저가 받는다 — 서버에서 auth() 를 부르면 모든 페이지가 캐시 불가가 된다 */}
        <AstryxProviders>
        <SessionProvider>
          {/* Google AdSense — 광고 지면이 있는 경로에서만 (로그인·가입·/me·/mypage·소개·404 는 싣지 않는다) */}
          <AdSenseScript clientId={adsenseId} />
          <RouteTracker />
          {/* 페이지 유형별 측정 (GA4 ID 가 있을 때만) */}
          {gaId && <Analytics gaId={gaId} />}
        <BookmarkProvider>
          {/* 내비게이션 */}
          <NavBar />

          {/* 광고가 나오는 화면은 본문 위에 '공식 정부 사이트 아님' 고지 */}
          <NotOfficialNotice />

          {/* 왼쪽 고정 사이드바 광고 (데스크탑, 본문과 겹치지 않을 때만) */}
          <LeftRailAd />

          {/* 오른쪽 아래 이동 버튼 (맨 위·맨 밑) — 상세는 페이지가 직접 그린다 */}
          <SiteFloatingNav />

          {/* 본문 */}
          {/* 화면마다 따로 두지 않는다 — 여기 하나가 모든 화면의 main 이다 */}
          <main id="main-content">{children}</main>

          {/* 푸터 */}
          {/* 푸터 배너 광고는 2026-12-04 에 걷었다 — 스크롤을 다 내려야 보이는 자리라 채움률이 낮았다.
              광고 자리는 왼쪽 레일·본문 중간·목록 인피드가 맡는다(lib/ad-policy.ts) */}
          <footer className="site-footer border-t border-[var(--border)] bg-[var(--bg)] mt-16">
            {/* 푸터 링크 그리드 */}
            <div className="max-w-[1120px] mx-auto px-4 py-10">
              {/* 같은 운영자의 네 사이트 — 어느 화면에서든 같은 자리에 둔다 */}
              <MoaSeriesFooter current="gov" />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-8 mb-10">

                {/* 브랜드 */}
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <Text weight="bold">복지모아</Text>
                  </div>
                  <Text as="p" display="block" size="sm" color="secondary">
                    매일 자동 업데이트되는 정부지원사업 정보를 한눈에 확인하고 맞춤 알림을 받으세요.
                  </Text>
                  <Text as="p" display="block" size="sm" color="secondary">
                    © {new Date().getFullYear()} 복지모아 · 공식 정부 사이트가 아닙니다
                  </Text>
                </div>

                {/* 카테고리 링크 */}
                <div>
                  <Heading level={3} className="eyebrow mb-3.5">카테고리</Heading>
                  <ul className="space-y-2">
                    <li>
                      <AxLink href="/open" size="sm" color="secondary" weight="semibold">지금 신청 가능한 지원 총정리</AxLink>
                    </li>
                    <li>
                      <AxLink href="/latest" size="sm" color="secondary" weight="semibold">이번 주 새 지원·마감 임박</AxLink>
                    </li>
                    <li>
                      <AxLink href="/glossary" size="sm" color="secondary">복지 용어 사전</AxLink>
                    </li>
                    <li>
                      <AxLink href="/guide" size="sm" color="secondary" weight="semibold">상황별 지원 가이드</AxLink>
                    </li>
                    <li>
                      <AxLink href="/compare" size="sm" color="secondary" weight="semibold">제도 비교</AxLink>
                    </li>
                    <li>
                      {/* 연말에 다음 해로 자동 전환 — 연도를 코드에 박지 않는다 (lib/next-year.ts) */}
                      <AxLink href="/next-year" size="sm" color="secondary" weight="semibold">{nextYearInfo().year}년 달라지는 점</AxLink>
                    </li>
                    <li>
                      <AxLink href="/community" size="sm" color="secondary" weight="semibold">회원 후기·꿀팁 &amp; 건의</AxLink>
                    </li>
                    {CATEGORY_PAGES.map((c) => (
                      <li key={c.slug}>
                        <AxLink href={`/category/${c.slug}`} size="sm" color="secondary">{c.label} 지원사업</AxLink>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* 지역 링크 */}
                <div>
                  <Heading level={3} className="eyebrow mb-3.5">지역별</Heading>
                  <ul className="grid grid-cols-2 gap-x-4 gap-y-2">
                    {regions.map((name) => ({ name, filter: name })).map((item) => (
                      <li key={item.filter}>
                        <AxLink href={`/region/${encodeURIComponent(item.filter)}`} size="sm" color="secondary">{item.name} 지원사업</AxLink>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="border-t border-[var(--border)] pt-6 text-center">
                {/* 신뢰 페이지 — 모든 페이지 푸터에 노출 */}
                <nav aria-label="사이트 정보" className="mb-3">
                  <ul className="flex flex-wrap justify-center gap-x-4 gap-y-2">
                    {TRUST_PAGES.map((p) => (
                      <li key={p.href}>
                        <AxLink href={p.href} size="sm" color="secondary" weight={p.href === "/privacy" ? "semibold" : "normal"}>{p.label}</AxLink>
                      </li>
                    ))}
                  </ul>
                </nav>
                <Text as="p" display="block" size="sm" color="secondary">
                  본 사이트는 공공데이터를 활용하며 공식 정부 사이트가 아닙니다
                </Text>
              </div>
            </div>
          </footer>
        </BookmarkProvider>
        </SessionProvider>
        </AstryxProviders>
      </body>
    </html>
  );
}
