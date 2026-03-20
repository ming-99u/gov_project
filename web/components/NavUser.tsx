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
        className="text-sm font-medium text-gray-600 hover:text-gray-900"
      >
        🔔 알림 설정
      </Link>
      <span className="text-sm text-gray-400">{name}</span>
      <button
        onClick={() => signOut({ callbackUrl: "/" })}
        className="text-sm text-gray-400 hover:text-gray-600 transition-colors"
      >
        로그아웃
      </button>
    </>
  );
}
