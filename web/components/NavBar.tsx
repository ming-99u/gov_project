"use client";

import { useSession } from "next-auth/react";
import Link from "next/link";
import NavUser from "./NavUser";

export default function NavBar() {
  const { data: session, status } = useSession();

  return (
    <nav className="sticky top-0 z-20 bg-[#FAF8F5]/90 backdrop-blur-md border-b border-[#F0EBE3]">
      <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between">

        {/* 로고 + 메뉴 */}
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2 group">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-600 to-amber-800 flex items-center justify-center shadow-sm">
              <span className="text-white text-xs font-bold">복</span>
            </div>
            <span className="font-semibold text-stone-800 group-hover:text-amber-700 transition-colors text-sm tracking-tight">
              복지알리미
            </span>
          </Link>

          <Link
            href="/calculator"
            className="flex items-center gap-1.5 text-sm text-stone-500 hover:text-amber-700 transition-colors font-medium"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 11h.01M12 11h.01M15 11h.01M4 19h16a2 2 0 002-2V7a2 2 0 00-2-2H4a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
            <span className="hidden sm:inline">자격 진단</span>
          </Link>
        </div>

        {/* 우측 액션 */}
        <div className="flex items-center gap-3">
          {status === "loading" ? (
            <div className="h-4 w-24 bg-stone-200 animate-pulse rounded-full" />
          ) : session ? (
            <NavUser name={session.user?.name} />
          ) : (
            <>
              <Link
                href="/auth/login"
                className="text-sm text-stone-500 hover:text-stone-800 transition-colors"
              >
                로그인
              </Link>
              <Link
                href="/auth/signup"
                className="text-sm font-semibold text-white bg-stone-800 hover:bg-stone-700 px-4 py-1.5 rounded-lg transition-colors shadow-sm"
              >
                무료 가입
              </Link>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}
