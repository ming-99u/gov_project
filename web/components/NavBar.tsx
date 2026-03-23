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
        <Link href="/" className="flex items-center gap-2 group">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-600 to-blue-700 flex items-center justify-center shadow-sm">
            <span className="text-white text-xs font-bold">복</span>
          </div>
          <span className="font-semibold text-slate-900 group-hover:text-blue-600 transition-colors text-sm tracking-tight">
            복지알리미
          </span>
        </Link>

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
