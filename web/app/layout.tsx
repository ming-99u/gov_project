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
      <body className="bg-gray-50 text-gray-900 antialiased" suppressHydrationWarning>
        <SessionProvider session={session}>
          {/* 내비게이션 */}
          <NavBar />

          {/* 본문 */}
          {children}

          {/* 푸터 */}
          <footer className="bg-white border-t border-gray-100 mt-16 py-8">
            <div className="max-w-4xl mx-auto px-4 text-center">
              <p className="text-sm text-gray-400">
                © 2025 복지알리미 — 매일 최신 정부지원사업 자동 업데이트
              </p>
              <p className="text-xs text-gray-300 mt-1">
                본 사이트는 공공데이터를 활용하며 공식 정부 사이트가 아닙니다
              </p>
            </div>
          </footer>
        </SessionProvider>
      </body>
    </html>
  );
}
