"use client";

import { useSession } from "next-auth/react";
import Link from "next/link";
import NavUser from "./NavUser";

export default function NavBar() {
  const { data: session, status } = useSession();

  return (
    <nav className="sticky top-0 z-20 border-b border-white/[0.06] bg-[#09090b]/80 backdrop-blur-xl">
      <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between">
        {/* 로고 */}
        <Link href="/" className="flex items-center gap-2 group">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center">
            <span className="text-white text-xs font-bold">복</span>
          </div>
          <span className="font-semibold text-zinc-100 group-hover:text-white transition-colors text-sm tracking-tight">
            복지알리미
          </span>
        </Link>

        {/* 우측 액션 */}
        <div className="flex items-center gap-3">
          {status === "loading" ? (
            <div className="h-4 w-24 bg-white/10 animate-pulse rounded-full" />
          ) : session ? (
            <NavUser name={session.user?.name} />
          ) : (
            <>
              <Link
                href="/auth/login"
                className="text-sm text-zinc-400 hover:text-zinc-100 transition-colors"
              >
                로그인
              </Link>
              <Link
                href="/auth/signup"
                className="text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 px-4 py-1.5 rounded-lg transition-colors"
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
