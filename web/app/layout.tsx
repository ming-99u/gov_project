import type { Metadata } from "next";
import "./globals.css";
import { SessionProvider } from "next-auth/react";
import { auth } from "@/lib/auth";
import Script from "next/script";
import Link from "next/link";
import NavBar from "@/components/NavBar";
import AdGate from "@/components/AdGate";

export const metadata: Metadata = {
  title: {
    default: "복지알리미 — 정부지원사업 한눈에",
    template: "%s | 복지알리미",
  },
  description:
    "출산·육아·청년·주거·창업 정부지원사업을 한눈에 확인하고 맞춤 알림을 받으세요",
  keywords: ["정부지원사업", "복지", "보조금", "지원금", "청년지원"],
  openGraph: {
    type: "website",
    locale: "ko_KR",
    siteName: "복지알리미",
  },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  const adsenseId = process.env.NEXT_PUBLIC_ADSENSE_ID;

  return (
    <html lang="ko" suppressHydrationWarning>
      <head suppressHydrationWarning>
        {/* Pretendard 폰트 프리커넥트 */}
        <link rel="preconnect" href="https://cdn.jsdelivr.net" />
        {/* Google AdSense */}
        {adsenseId && (
          <Script
            async
            src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${adsenseId}`}
            crossOrigin="anonymous"
            strategy="afterInteractive"
          />
        )}
      </head>
      <body className="bg-[var(--bg)] text-[var(--text)] antialiased" suppressHydrationWarning>
        <SessionProvider session={session}>
          {/* 내비게이션 */}
          <NavBar />

          {/* ── 좌우 사이드 고정 광고 (뷰포트 충분히 넓을 때만) ── */}
          <div
            className="fixed top-36 z-10"
            style={{
              display: "none",
              right: "max(8px, calc(50% - 512px - 168px))",
            }}
            id="side-ad-right"
          >
            <div className="w-40">
              <AdGate surface="side" slot="sidebar-sticky" />
            </div>
          </div>
          <script
            dangerouslySetInnerHTML={{
              __html: `
                function checkSideAds() {
                  var minWidth = 1024 + 168 * 2 + 32;
                  var show = window.innerWidth >= minWidth;
                  var r = document.getElementById('side-ad-right');
                  if (r) r.style.display = show ? 'block' : 'none';
                }
                checkSideAds();
                window.addEventListener('resize', checkSideAds);
              `,
            }}
          />

          {/* 본문 */}
          <div id="main-content">{children}</div>

          {/* 푸터 */}
          <footer className="border-t border-[var(--border)] bg-[var(--bg)] mt-16">
            {/* 푸터 배너 광고 */}
            <div className="max-w-[1120px] mx-auto px-4 pt-8">
              <div className="ad-banner-wrap">
                <AdGate surface="footer" slot="footer-banner" />
              </div>
            </div>

            {/* 푸터 링크 그리드 */}
            <div className="max-w-[1120px] mx-auto px-4 py-10">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-8 mb-10">

                {/* 브랜드 */}
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <span
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] text-[10px] font-extrabold text-white"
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
                  <p className="text-[11px] text-[var(--text-subtle)] mt-3">
                    © {new Date().getFullYear()} 복지알리미 · 공식 정부 사이트가 아닙니다
                  </p>
                </div>

                {/* 카테고리 링크 */}
                <div>
                  <h3 className="eyebrow mb-3.5">카테고리</h3>
                  <ul className="space-y-2">
                    {[
                      { name: "출산 지원사업", cat: "출산" },
                      { name: "육아 지원사업", cat: "육아" },
                      { name: "청년 지원사업", cat: "청년" },
                      { name: "주거 지원사업", cat: "주거" },
                      { name: "창업 지원사업", cat: "창업" },
                      { name: "기타복지 지원사업", cat: "기타복지" },
                    ].map((item) => (
                      <li key={item.cat}>
                        <Link
                          href={`/?cat=${encodeURIComponent(item.cat)}&all=1`}
                          className="text-xs text-[var(--text-subtle)] hover:text-[var(--accent-dark)] transition-colors"
                        >
                          {item.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* 지역 링크 */}
                <div>
                  <h3 className="eyebrow mb-3.5">지역별</h3>
                  <ul className="grid grid-cols-2 gap-x-4 gap-y-2">
                    {[
                      { name: "서울", filter: "서울" },
                      { name: "경기", filter: "경기" },
                      { name: "부산", filter: "부산" },
                      { name: "인천", filter: "인천" },
                      { name: "대구", filter: "대구" },
                      { name: "대전", filter: "대전" },
                      { name: "광주", filter: "광주" },
                      { name: "제주", filter: "제주" },
                    ].map((item) => (
                      <li key={item.filter}>
                        <Link
                          href={`/?region=${encodeURIComponent(item.filter)}`}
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
                <p className="text-xs text-[var(--text-subtle)]">
                  본 사이트는 공공데이터를 활용하며 공식 정부 사이트가 아닙니다
                </p>
              </div>
            </div>
          </footer>
        </SessionProvider>
      </body>
    </html>
  );
}
