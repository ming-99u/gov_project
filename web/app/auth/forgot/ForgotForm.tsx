"use client";

import { useState } from "react";
import Link from "next/link";

const inputClass = `
  w-full px-4 py-3 rounded-xl text-sm text-[var(--text)] placeholder-stone-400
  bg-white border border-[var(--border)]
  focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)]
  transition-all
`.trim();

export default function ForgotForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/forgot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.");
      } else {
        setSent(true);
      }
    } catch {
      setError("연결이 어려워요. 잠시 후 다시 시도해 주세요.");
    }
    setLoading(false);
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-2 group">
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] text-sm font-extrabold text-white" style={{ background: "var(--accent)" }} aria-hidden="true">복</span>
            <span className="text-lg font-semibold text-[var(--text)] group-hover:text-[var(--accent-dark)] transition-colors">복지알리미</span>
          </Link>
          <p className="text-[var(--text-muted)] text-sm mt-3">비밀번호를 새로 정할 링크를 보내 드려요</p>
        </div>

        <div className="bg-white rounded-2xl p-7 space-y-5 border border-[var(--border)] shadow-sm">
          {sent ? (
            // 가입 여부를 알려주지 않기 위해, 가입된 메일이든 아니든 같은 문구를 보여 준다
            <div className="space-y-4" role="status">
              <p className="text-sm leading-relaxed text-[var(--text)]">
                <strong>{email}</strong> 으로 메일을 보냈어요.<br />
                메일함에서 <strong>새 비밀번호 정하기</strong> 를 눌러 주세요.
              </p>
              <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                링크는 30분 동안만 열려요. 메일이 안 보이면 스팸함도 확인해 주세요.
                가입된 이메일일 때만 메일이 갑니다.
              </p>
              <Link href="/auth/login" className="block w-full text-center py-3 bg-[var(--text)] text-white rounded-xl text-sm font-semibold transition-colors shadow-sm">
                로그인으로 돌아가기
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label htmlFor="forgot-email" className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">가입한 이메일</label>
                <input id="forgot-email" autoComplete="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                  required placeholder="your@email.com" className={inputClass} />
              </div>

              {error && (
                <p className="text-xs text-[var(--danger)] px-3 py-2.5 rounded-xl bg-[var(--danger-soft)] border border-[var(--danger-border)]">
                  {error}
                </p>
              )}

              <button type="submit" disabled={loading}
                className="w-full py-3 bg-[var(--text)] text-white rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors shadow-sm mt-1">
                {loading ? "보내는 중..." : "재설정 링크 받기"}
              </button>
            </form>
          )}

          {!sent && (
            <p className="text-center text-xs text-[var(--text-muted)]">
              비밀번호가 기억났나요?{" "}
              <Link href="/auth/login" className="text-[var(--accent-dark)] font-medium transition-colors">
                로그인
              </Link>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
