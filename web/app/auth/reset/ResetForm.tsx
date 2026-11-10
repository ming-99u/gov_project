"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";

// lib/password-reset.ts 의 MIN_PASSWORD_LENGTH 와 같은 값. 거기서 가져오면 node:crypto 가
// 클라이언트 번들로 딸려 온다 — 서버가 어차피 다시 검사하므로 여기선 숫자만 둔다.
const MIN_PASSWORD_LENGTH = 8;

const inputClass = `
  w-full px-4 py-3 rounded-xl text-sm text-[var(--text)] placeholder-stone-400
  bg-white border border-[var(--border)]
  focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)]
  transition-all
`.trim();

export default function ResetForm() {
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // 두 번 입력이 다른 건 서버에 갈 것도 없이 여기서 잡는다
    if (password !== confirm) {
      setError("두 비밀번호가 서로 달라요");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "비밀번호를 바꾸지 못했어요.");
      } else {
        setDone(true);
        // 새 비밀번호로 직접 로그인하게 한다 (자동 로그인하지 않는다)
        setTimeout(() => router.push("/auth/login"), 2000);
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
          <p className="text-[var(--text-muted)] text-sm mt-3">새 비밀번호를 정해 주세요</p>
        </div>

        <div className="bg-white rounded-2xl p-7 space-y-5 border border-[var(--border)] shadow-sm">
          {!token ? (
            <div className="space-y-4">
              <p className="text-sm leading-relaxed text-[var(--text)]">링크가 올바르지 않아요.</p>
              <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                메일의 버튼을 다시 눌러 주세요. 주소가 잘려서 붙여진 걸 수도 있어요.
              </p>
              <Link href="/auth/forgot" className="block w-full text-center py-3 bg-[var(--text)] text-white rounded-xl text-sm font-semibold shadow-sm">
                링크 다시 받기
              </Link>
            </div>
          ) : done ? (
            <div className="space-y-4" role="status">
              <p className="text-sm leading-relaxed text-[var(--text)]">
                비밀번호를 바꿨어요. 새 비밀번호로 로그인해 주세요.
              </p>
              <Link href="/auth/login" className="block w-full text-center py-3 bg-[var(--text)] text-white rounded-xl text-sm font-semibold shadow-sm">
                로그인하러 가기
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label htmlFor="reset-password" className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">새 비밀번호</label>
                <input id="reset-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                  required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password"
                  placeholder={`${MIN_PASSWORD_LENGTH}자 이상`} className={inputClass} />
              </div>
              <div>
                <label htmlFor="reset-confirm" className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">새 비밀번호 확인</label>
                <input id="reset-confirm" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)}
                  required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password"
                  placeholder="한 번 더" className={inputClass} />
              </div>

              {error && (
                <p className="text-xs text-[var(--danger)] px-3 py-2.5 rounded-xl bg-[var(--danger-soft)] border border-[var(--danger-border)]">
                  {error}{" "}
                  <Link href="/auth/forgot" className="underline underline-offset-2">링크 다시 받기</Link>
                </p>
              )}

              <button type="submit" disabled={loading}
                className="w-full py-3 bg-[var(--text)] text-white rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors shadow-sm mt-1">
                {loading ? "바꾸는 중..." : "비밀번호 바꾸기"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
