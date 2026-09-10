"use client";

import { useSession } from "next-auth/react";
import Link from "next/link";
import NavUser from "./NavUser";

export default function NavBar() {
  const { data: session, status } = useSession();

  return (
    <nav className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">

        <div className="flex items-center gap-5">
          <Link href="/" className="group flex items-center gap-2">
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-[11.5px] font-extrabold text-white"
              style={{ background: "var(--accent)" }}
              aria-hidden="true"
            >
              복
            </span>
            <span className="text-[15px] font-bold text-[var(--text)] transition-colors group-hover:text-[var(--accent-dark)]">
              복지알리미
            </span>
          </Link>

          <span className="hidden h-3.5 w-px bg-[var(--border-strong)] sm:block" />

          <Link
            href="/me"
            className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-muted)] transition-colors hover:text-[var(--accent-dark)]"
          >
            <svg className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4M12 3a9 9 0 100 18 9 9 0 000-18z" />
            </svg>
            내 조건
          </Link>

          <Link
            href="/calculator"
            className="hidden items-center gap-1.5 text-[13px] font-semibold text-[var(--text-muted)] transition-colors hover:text-[var(--accent-dark)] sm:flex"
          >
            <svg className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round"
                d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 11h.01M12 11h.01M15 11h.01M4 19h16a2 2 0 002-2V7a2 2 0 00-2-2H4a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
            자격 진단
          </Link>
        </div>

        <div className="flex items-center gap-1.5">
          {status === "loading" ? (
            <div className="skeleton-shimmer h-7 w-24 rounded-[var(--r-md)]" />
          ) : session ? (
            <NavUser name={session.user?.name} />
          ) : (
            <>
              <Link href="/auth/login" className="btn btn-ghost h-8 px-3 text-[13px]">
                로그인
              </Link>
              <Link href="/auth/signup" className="btn btn-primary h-8 px-3.5 text-[13px]">
                무료 가입
              </Link>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}
