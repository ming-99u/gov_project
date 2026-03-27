import type { Metadata } from "next";
import "./globals.css";
import { SessionProvider } from "next-auth/react";
import { auth } from "@/lib/auth";
import Script from "next/script";
import Link from "next/link";
import NavBar from "@/components/NavBar";
import AdSlot from "@/components/AdSlot";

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
      <body className="bg-[#FAF8F5] text-[#1C1917] antialiased" suppressHydrationWarning>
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
              <AdSlot slot="sidebar-sticky" />
            </div>
          </div>
          <div
            className="fixed top-36 z-10"
            style={{
              display: "none",
              left: "max(8px, calc(50% - 512px - 168px))",
            }}
            id="side-ad-left"
          >
            <div className="w-40">
              <AdSlot slot="sidebar-sticky" />
            </div>
          </div>
          <script
            dangerouslySetInnerHTML={{
              __html: `
                function checkSideAds() {
                  var minWidth = 1024 + 168 * 2 + 32;
                  var show = window.innerWidth >= minWidth;
                  var r = document.getElementById('side-ad-right');
                  var l = document.getElementById('side-ad-left');
                  if (r) r.style.display = show ? 'block' : 'none';
                  if (l) l.style.display = show ? 'block' : 'none';
                }
                checkSideAds();
                window.addEventListener('resize', checkSideAds);
              `,
            }}
          />

          {/* 본문 */}
          {children}

          {/* 푸터 */}
          <footer className="border-t border-[#F0EBE3] bg-[#FAF8F5] mt-16">
            {/* 푸터 배너 광고 */}
            <div className="max-w-5xl mx-auto px-4 pt-8">
              <div className="ad-banner-wrap">
                <AdSlot slot="footer-banner" />
              </div>
            </div>

            {/* 푸터 링크 그리드 */}
            <div className="max-w-5xl mx-auto px-4 py-10">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-8 mb-10">

                {/* 브랜드 */}
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <div
                      className="w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0"
                      style={{
                        background: "linear-gradient(135deg, #D97706 0%, #92400E 100%)",
                      }}
                    >
                      <span className="text-white text-[10px] font-extrabold">복</span>
                    </div>
                    <span className="font-bold text-stone-700 text-sm" style={{ letterSpacing: "-0.03em" }}>
                      복지알리미
                    </span>
                  </div>
                  <p className="text-xs text-stone-400 leading-relaxed">
                    매일 자동 업데이트되는 정부지원사업 정보를 한눈에 확인하고 맞춤 알림을 받으세요.
                  </p>
                  <p className="text-[11px] text-stone-300 mt-3">
                    © 2025 복지알리미 · 공식 정부 사이트가 아닙니다
                  </p>
                </div>

                {/* 카테고리 링크 */}
                <div>
                  <h3 className="text-xs font-bold text-stone-500 mb-3 uppercase tracking-wider">카테고리</h3>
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
                          className="text-xs text-stone-400 hover:text-amber-700 transition-colors"
                        >
                          {item.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* 지역 링크 */}
                <div>
                  <h3 className="text-xs font-bold text-stone-500 mb-3 uppercase tracking-wider">지역별</h3>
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
                          className="text-xs text-stone-400 hover:text-amber-700 transition-colors"
                        >
                          {item.name} 지원사업
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="border-t border-[#F0EBE3] pt-6 text-center">
                <p className="text-xs text-stone-400">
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
