"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";

const inputClass = `
  w-full px-4 py-3 rounded-xl text-sm text-[var(--text)] placeholder-stone-400
  bg-white border border-[var(--border)]
  focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)]
  transition-all
`.trim();

/** 동일 오리진 상대경로만 허용 — 외부 URL 리디렉션(Open Redirect) 방지 */
function sanitizeCallbackUrl(raw: string | null): string {
  if (!raw) return "/";
  // /로 시작하되 //로 시작하지 않는 상대경로만 허용
  return /^\/(?!\/)/.test(raw) ? raw : "/";
}

export default function LoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = sanitizeCallbackUrl(searchParams.get("callbackUrl"));

  const [email, setEmail]       = useState("");
  const [password, setPassword] = useState("");
  const [error, setError]       = useState("");
  const [loading, setLoading]   = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    const res = await signIn("credentials", { email, password, redirect: false, callbackUrl });
    if (res?.error) {
      setError("이메일 또는 비밀번호가 올바르지 않습니다");
    } else {
      router.push(callbackUrl);
    }
    setLoading(false);
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        {/* 로고 */}
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-2 group">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-600 to-amber-800 flex items-center justify-center shadow-sm">
              <span className="text-white text-sm font-bold">복</span>
            </div>
            <span className="text-lg font-semibold text-[var(--text)] group-hover:text-[var(--accent-dark)] transition-colors">복지알리미</span>
          </Link>
          <p className="text-[var(--text-muted)] text-sm mt-3">로그인하여 맞춤 알림을 받으세요</p>
        </div>

        <div className="bg-white rounded-2xl p-7 space-y-5 border border-[var(--border)] shadow-sm">

          {/* Google */}
          <button
            onClick={() => signIn("google", { callbackUrl })}
            className="w-full flex items-center justify-center gap-3 py-2.5 rounded-xl text-sm font-medium text-[var(--text)] border border-[var(--border)] hover:bg-[var(--bg)] hover:border-[var(--border-strong)] transition-all"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
            </svg>
            Google로 계속하기
          </button>

          <div className="flex items-center gap-3">
            <div className="flex-1 h-px bg-[var(--border)]" />
            <span className="text-xs text-[var(--text-subtle)]">또는</span>
            <div className="flex-1 h-px bg-[var(--border)]" />
          </div>

          {/* 폼 */}
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">이메일</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                required placeholder="your@email.com" className={inputClass} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">비밀번호</label>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                required placeholder="••••••••" className={inputClass} />
            </div>

            {error && (
              <p className="text-xs text-[var(--danger)] px-3 py-2.5 rounded-xl bg-[var(--danger-soft)] border border-[var(--danger-border)]">
                {error}
              </p>
            )}

            <button type="submit" disabled={loading}
              className="w-full py-3 bg-[var(--text)] hover:bg-[var(--text)] text-white rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors shadow-sm mt-1">
              {loading ? "로그인 중..." : "로그인"}
            </button>
          </form>

          <p className="text-center text-xs text-[var(--text-muted)]">
            계정이 없으신가요?{" "}
            <Link href="/auth/signup" className="text-[var(--accent-dark)] hover:text-[var(--accent-dark)] font-medium transition-colors">
              회원가입
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
