"use client";

import { signOut } from "next-auth/react";
import Link from "next/link";

interface NavUserProps {
  name?: string | null;
}

export default function NavUser({ name }: NavUserProps) {
  return (
    <>
      <Link
        href="/mypage"
        className="flex items-center gap-1.5 text-sm text-[var(--text-muted)] hover:text-[var(--accent-dark)] transition-colors"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
            d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
        </svg>
        알림 설정
      </Link>
      <span className="text-xs text-[var(--text-subtle)] hidden sm:block">{name}</span>
      <button
        onClick={() => signOut({ callbackUrl: "/" })}
        className="text-sm text-[var(--text-subtle)] hover:text-[var(--text)] transition-colors"
      >
        로그아웃
      </button>
    </>
  );
}
