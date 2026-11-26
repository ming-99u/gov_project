import type { Metadata } from "next";
import "./globals.css";
import AstryxProviders from "@/components/AstryxProviders";
import { SessionProvider } from "next-auth/react";
import BookmarkProvider from "@/components/BookmarkProvider";
import RouteTracker from "@/components/RouteTracker";
import Link from "next/link";
import NavBar from "@/components/NavBar";
import AdGate from "@/components/AdGate";
import LeftRailAd from "@/components/LeftRailAd";
import NotOfficialNotice from "@/components/NotOfficialNotice";
import Analytics from "@/components/Analytics";
import AdSenseScript from "@/components/AdSenseScript";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL, CATEGORY_PAGES, TRUST_PAGES } from "@/lib/site";
import { getProgramStats } from "@/lib/stats";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "복지알리미 — 흩어진 정부지원사업을 한곳에",
    template: "%s | 복지알리미",
  },
  description: SITE_DESCRIPTION,
  keywords: ["정부지원사업", "복지", "지원금", "보조금", "청년지원", "출산지원금", "육아지원", "주거지원", "창업지원"],
  applicationName: SITE_NAME,
  alternates: { canonical: "/", types: { "application/rss+xml": [{ url: "/rss.xml", title: "복지알리미 새 지원사업" }] } },
  openGraph: {
    type: "website",
    locale: "ko_KR",
    siteName: SITE_NAME,
    url: SITE_URL,
    images: [{ url: "/og-default.png", width: 1200, height: 630, alt: "복지알리미" }],
  },
  twitter: { card: "summary_large_image" },
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/favicon.ico", sizes: "32x32 16x16" }], shortcut: "/favicon.ico", apple: "/apple-icon.png" },
  // 검색엔진 소유 확인 — 값은 배포 환경변수 (네이버 서치어드바이저 / 구글 서치콘솔). DNS 로 인증했다면 비워 둬도 된다
  verification: {
    ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION && { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION }),
    ...(process.env.NEXT_PUBLIC_NAVER_SITE_VERIFICATION && { other: { "naver-site-verification": process.env.NEXT_PUBLIC_NAVER_SITE_VERIFICATION } }),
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

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const adsenseId = process.env.NEXT_PUBLIC_ADSENSE_ID;
  // 바닥글 지역 링크 — 글이 있는 시도만 (글 많은 순, 최대 8곳). 예전엔 고정 8곳이라 경기·부산·광주처럼 0건인 빈 페이지로 보냈다.
  // 통계를 못 읽으면 예전 목록 그대로.
  const stats = await getProgramStats().catch(() => null);
  const footerRegions = stats
    ? Object.entries(stats.byRegion).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name]) => name)
    : ["서울", "경기", "부산", "인천", "대구", "대전", "광주", "제주"];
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

          {/* 본문 */}
          {/* 화면마다 따로 두지 않는다 — 여기 하나가 모든 화면의 main 이다 */}
          <main id="main-content">{children}</main>

          {/* 푸터 */}
          <footer className="site-footer border-t border-[var(--border)] bg-[var(--bg)] mt-16">
            {/* 푸터 배너 광고 */}
            {/* 광고가 허용되지 않는 페이지에서는 감싸는 칸도 남기지 않는다 */}
            <div className="max-w-[1120px] mx-auto px-4">
              <AdGate surface="footer" slot="footer-banner" byPath="footer" className="ad-banner-wrap mt-8" />
            </div>

            {/* 푸터 링크 그리드 */}
            <div className="max-w-[1120px] mx-auto px-4 py-10">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-8 mb-10">

                {/* 브랜드 */}
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <span
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] text-[13px] font-extrabold text-white"
                      style={{ background: "var(--accent)" }}
                      aria-hidden="true"
                    >
                      복
                    </span>
                    <span className="font-bold text-[var(--text)] text-sm" style={{ letterSpacing: "-0.03em" }}>
                      복지알리미
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-subtle)] leading-relaxed">
                    매일 자동 업데이트되는 정부지원사업 정보를 한눈에 확인하고 맞춤 알림을 받으세요.
                  </p>
                  <p className="text-[13px] text-[var(--text-subtle)] mt-3">
                    © {new Date().getFullYear()} 복지알리미 · 공식 정부 사이트가 아닙니다
                  </p>
                </div>

                {/* 카테고리 링크 */}
                <div>
                  <h3 className="eyebrow mb-3.5">카테고리</h3>
                  <ul className="space-y-2">
                    <li>
                      <Link href="/latest" className="text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--accent-dark)] transition-colors">
                        이번 주 새 지원·마감 임박
                      </Link>
                    </li>
                    <li>
                      <Link href="/glossary" className="text-xs text-[var(--text-subtle)] hover:text-[var(--accent-dark)] transition-colors">
                        복지 용어 사전
                      </Link>
                    </li>
                    <li>
                      <Link href="/guide" className="text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--accent-dark)] transition-colors">
                        상황별 지원 가이드
                      </Link>
                    </li>
                    <li>
                      <Link href="/compare" className="text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--accent-dark)] transition-colors">
                        제도 비교
                      </Link>
                    </li>
                    <li>
                      <Link href="/community" className="text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--accent-dark)] transition-colors">
                        회원 후기·꿀팁 &amp; 질문
                      </Link>
                    </li>
                    {CATEGORY_PAGES.map((c) => (
                      <li key={c.slug}>
                        <Link
                          href={`/category/${c.slug}`}
                          className="text-xs text-[var(--text-subtle)] hover:text-[var(--accent-dark)] transition-colors"
                        >
                          {c.label} 지원사업
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* 지역 링크 */}
                <div>
                  <h3 className="eyebrow mb-3.5">지역별</h3>
                  <ul className="grid grid-cols-2 gap-x-4 gap-y-2">
                    {footerRegions.map((name) => ({ name, filter: name })).map((item) => (
                      <li key={item.filter}>
                        <Link
                          href={`/region/${encodeURIComponent(item.filter)}`}
                          className="text-xs text-[var(--text-subtle)] hover:text-[var(--accent-dark)] transition-colors"
                        >
                          {item.name} 지원사업
                        </Link>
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
                        <Link
                          href={p.href}
                          className={`text-xs transition-colors hover:text-[var(--accent-dark)] ${
                            p.href === "/privacy" ? "font-semibold text-[var(--text-muted)]" : "text-[var(--text-subtle)]"
                          }`}
                        >
                          {p.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </nav>
                <p className="text-xs text-[var(--text-subtle)]">
                  본 사이트는 공공데이터를 활용하며 공식 정부 사이트가 아닙니다
                </p>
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
