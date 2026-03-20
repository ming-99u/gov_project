"use client";

import { useSession } from "next-auth/react";
import Link from "next/link";
import NavUser from "./NavUser";

export default function NavBar() {
  const { data: session, status } = useSession();

  return (
    <nav className="bg-white border-b border-gray-100 sticky top-0 z-20">
      <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
        <Link href="/" className="font-bold text-gray-900 text-lg">
          복지알리미
        </Link>
        <div className="flex items-center gap-4">
          {status === "loading" ? (
            <div className="h-4 w-24 bg-gray-100 animate-pulse rounded" />
          ) : session ? (
            <NavUser name={session.user?.name} />
          ) : (
            <>
              <Link
                href="/auth/login"
                className="text-sm text-gray-600 hover:text-gray-900"
              >
                로그인
              </Link>
              <Link
                href="/auth/signup"
                className="text-sm font-semibold text-white bg-blue-500 hover:bg-blue-600 px-4 py-2 rounded-lg transition-colors"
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
