"use client";

import { signOut } from "next-auth/react";

interface NavUserProps {
  name?: string | null;
}

export default function NavUser({ name }: NavUserProps) {
  return (
    <>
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
