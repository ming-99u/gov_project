"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";

interface NavUserProps {
  name?: string | null;
  isAdmin?: boolean;
}

export default function NavUser({ name, isAdmin }: NavUserProps) {
  return (
    <>
      {isAdmin && (
        <Link href="/admin" className="rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-dark)]">
          운영자
        </Link>
      )}
      <Link href="/mypage" className="text-xs text-[var(--text-subtle)] hover:text-[var(--text)]">
        <span className="hidden sm:inline">{name}</span>
        <span className="sm:hidden">내 정보</span>
      </Link>
      <button
        onClick={() => signOut({ callbackUrl: "/" })}
        className="text-sm text-[var(--text-subtle)] hover:text-[var(--text)] transition-colors"
      >
        로그아웃
      </button>
    </>
  );
}
