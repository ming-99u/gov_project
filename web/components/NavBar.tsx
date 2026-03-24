"use client";

import { useSession } from "next-auth/react";
import Link from "next/link";
import NavUser from "./NavUser";

export default function NavBar() {
  const { data: session, status } = useSession();

  return (
    <nav className="sticky top-0 z-20 bg-[#FAF8F5]/85 backdrop-blur-xl border-b border-[#F0EBE3]"
      style={{ boxShadow: "0 1px 0 rgba(0,0,0,0.04)" }}
    >
      <div className="max-w-5xl mx-auto px-4 py-3.5 flex items-center justify-between">

        {/* ── 로고 + 메뉴 ── */}
        <div className="flex items-center gap-7">
          <Link href="/" className="flex items-center gap-2 group">
            {/* 로고 아이콘 */}
            <div
              className="w-7 h-7 rounded-lg flex items-center justify-center shadow-sm flex-shrink-0"
              style={{
                background: "linear-gradient(135deg, #D97706 0%, #92400E 100%)",
                boxShadow: "0 1px 3px rgba(180,80,0,0.25)",
              }}
            >
              <span className="text-white text-[11px] font-extrabold tracking-tight">복</span>
            </div>
            <span
              className="font-bold text-stone-800 group-hover:text-amber-700 transition-colors text-[15px]"
              style={{ letterSpacing: "-0.03em" }}
            >
              복지알리미
            </span>
          </Link>

          {/* 구분선 */}
          <div className="hidden sm:block w-px h-4 bg-stone-200" />

          <Link
            href="/calculator"
            className="hidden sm:flex items-center gap-1.5 text-sm text-stone-500 hover:text-amber-700 transition-colors font-medium"
            style={{ letterSpacing: "-0.01em" }}
          >
            <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 11h.01M12 11h.01M15 11h.01M4 19h16a2 2 0 002-2V7a2 2 0 00-2-2H4a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
            자격 진단
          </Link>
        </div>

        {/* ── 우측 액션 ── */}
        <div className="flex items-center gap-2.5">
          {status === "loading" ? (
            <div className="h-4 w-20 bg-stone-200 animate-pulse rounded-full" />
          ) : session ? (
            <NavUser name={session.user?.name} />
          ) : (
            <>
              <Link
                href="/auth/login"
                className="text-sm text-stone-500 hover:text-stone-800 transition-colors px-2 py-1 font-medium"
                style={{ letterSpacing: "-0.01em" }}
              >
                로그인
              </Link>
              <Link
                href="/auth/signup"
                className="text-sm font-semibold text-white px-4 py-1.5 rounded-xl transition-all shadow-sm"
                style={{
                  background: "linear-gradient(135deg, #292524 0%, #1C1917 100%)",
                  letterSpacing: "-0.01em",
                  boxShadow: "0 1px 3px rgba(0,0,0,0.18), 0 1px 1px rgba(0,0,0,0.12)",
                }}
                onMouseEnter={(e) => {
                  (e.currentTarget as HTMLElement).style.opacity = "0.9";
                  (e.currentTarget as HTMLElement).style.transform = "translateY(-0.5px)";
                }}
                onMouseLeave={(e) => {
                  (e.currentTarget as HTMLElement).style.opacity = "1";
                  (e.currentTarget as HTMLElement).style.transform = "translateY(0)";
                }}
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
