import type { Metadata } from "next";
import "./globals.css";
import { SessionProvider } from "next-auth/react";
import { auth } from "@/lib/auth";
import Script from "next/script";
import NavBar from "@/components/NavBar";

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

          {/* 본문 */}
          {children}

          {/* 푸터 */}
          <footer className="border-t border-[#F0EBE3] bg-white mt-16 py-10">
            <div className="max-w-5xl mx-auto px-4 text-center">
              <p className="text-sm text-stone-500">
                © 2025 복지알리미 — 매일 최신 정부지원사업 자동 업데이트
              </p>
              <p className="text-xs text-stone-400 mt-1">
                본 사이트는 공공데이터를 활용하며 공식 정부 사이트가 아닙니다
              </p>
            </div>
          </footer>
        </SessionProvider>
      </body>
    </html>
  );
}
