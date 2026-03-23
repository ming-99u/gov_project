"use client";

import { useSession } from "next-auth/react";
import Link from "next/link";
import NavUser from "./NavUser";

export default function NavBar() {
  const { data: session, status } = useSession();

  return (
    <nav className="sticky top-0 z-20 bg-white border-b border-slate-200 shadow-sm">
      <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between">
        {/* 로고 */}
        <div className="flex items-center gap-5">
          <Link href="/" className="flex items-center gap-2 group">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-600 to-blue-700 flex items-center justify-center shadow-sm">
              <span className="text-white text-xs font-bold">복</span>
            </div>
            <span className="font-semibold text-slate-900 group-hover:text-blue-600 transition-colors text-sm tracking-tight">
              복지알리미
            </span>
          </Link>

          {/* 메뉴 */}
          <Link
            href="/calculator"
            className="flex items-center gap-1 text-sm text-slate-500 hover:text-blue-600 transition-colors font-medium"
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
            <div className="h-4 w-24 bg-slate-100 animate-pulse rounded-full" />
          ) : session ? (
            <NavUser name={session.user?.name} />
          ) : (
            <>
              <Link
                href="/auth/login"
                className="text-sm text-slate-500 hover:text-slate-900 transition-colors"
              >
                로그인
              </Link>
              <Link
                href="/auth/signup"
                className="text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 px-4 py-1.5 rounded-lg transition-colors shadow-sm"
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
