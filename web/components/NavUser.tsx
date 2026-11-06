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
