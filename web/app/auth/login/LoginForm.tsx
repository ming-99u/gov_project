"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { safeRedirect } from "@/lib/safe-url";
import Link from "next/link";
import SocialButtons from "@/components/SocialButtons";
import type { ProviderId } from "@/lib/oauth-providers";

const inputClass = `
  w-full px-4 py-3 rounded-xl text-sm text-[var(--text)] placeholder-stone-400
  bg-white border border-[var(--border)]
  focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)]
  transition-all
`.trim();

/** 동일 오리진 상대경로만 허용 — 외부 URL 리디렉션(Open Redirect) 방지 */

export default function LoginForm({ enabled }: { enabled: ProviderId[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = safeRedirect(searchParams.get("callbackUrl"));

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
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] text-sm font-extrabold text-white" style={{ background: "var(--accent)" }} aria-hidden="true">복</span>
            <span className="text-lg font-semibold text-[var(--text)] group-hover:text-[var(--accent-dark)] transition-colors">복지알리미</span>
          </Link>
          <h1 className="text-[var(--text-muted)] text-sm mt-3 font-normal">로그인하여 맞춤 알림을 받으세요</h1>
        </div>

        <div className="bg-white rounded-2xl p-7 space-y-5 border border-[var(--border)] shadow-xs">

          <SocialButtons enabled={enabled} callbackUrl={callbackUrl} />
          {enabled.length > 0 && (
            <p className="text-[13px] leading-relaxed text-[var(--text-subtle)] -mt-2">
              처음 소셜 계정으로 시작하면 <Link href="/terms" className="underline underline-offset-2">이용약관</Link>과{" "}
              <Link href="/privacy" className="underline underline-offset-2">개인정보처리방침</Link>에 동의한 것으로 봐요.
            </p>
          )}

          {enabled.length > 0 && (
            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-[var(--border)]" />
              <span className="text-xs text-[var(--text-subtle)]">또는 이메일로</span>
              <div className="h-px flex-1 bg-[var(--border)]" />
            </div>
          )}

          {/* 폼 */}
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label htmlFor="login-email" className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">이메일</label>
              <input id="login-email" autoComplete="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                required placeholder="your@email.com" className={inputClass} />
            </div>
            <div>
              <div className="flex items-baseline justify-between mb-1.5">
                <label htmlFor="login-password" className="block text-xs font-medium text-[var(--text-muted)]">비밀번호</label>
                <Link href="/auth/forgot" className="text-xs text-[var(--text-muted)] hover:text-[var(--accent-dark)] transition-colors">
                  비밀번호를 잊으셨나요?
                </Link>
              </div>
              <input id="login-password" autoComplete="current-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                required placeholder="••••••••" className={inputClass} />
            </div>

            {error && (
              <p className="text-xs text-[var(--danger)] px-3 py-2.5 rounded-xl bg-[var(--danger-soft)] border border-[var(--danger-border)]">
                {error}
              </p>
            )}

            <button type="submit" disabled={loading}
              className="w-full py-3 bg-[var(--text)] hover:bg-[var(--text)] text-white rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors shadow-xs mt-1">
              {loading ? "로그인 중..." : "로그인"}
            </button>
          </form>

          <p className="text-center text-xs text-[var(--text-muted)]">
            계정이 없으신가요?{" "}
            <Link href={`/auth/signup${callbackUrl === "/" ? "" : `?callbackUrl=${encodeURIComponent(callbackUrl)}`}`} className="text-[var(--accent-dark)] hover:text-[var(--accent-dark)] font-medium transition-colors">
              회원가입
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
