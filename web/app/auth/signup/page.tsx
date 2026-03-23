"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";

const inputClass = `
  w-full px-4 py-3 rounded-xl text-sm text-zinc-200 placeholder-zinc-600
  focus:outline-none focus:ring-1 focus:ring-blue-500/60 transition-all
`.trim();

const inputStyle = {
  background: "rgba(255,255,255,0.05)",
  border: "1px solid rgba(255,255,255,0.09)",
} as React.CSSProperties;

export default function SignupPage() {
  const router = useRouter();
  const [form, setForm] = useState({ email: "", name: "", password: "", passwordConfirm: "", phone: "" });
  const [error, setError]     = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (form.password !== form.passwordConfirm) { setError("비밀번호가 일치하지 않습니다"); return; }
    if (form.password.length < 8) { setError("비밀번호는 8자 이상이어야 합니다"); return; }

    setLoading(true);
    const res = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: form.email, name: form.name, password: form.password, phone: form.phone || undefined }),
    });

    if (!res.ok) {
      const data = await res.json();
      setError(data.error || "회원가입에 실패했습니다");
      setLoading(false);
      return;
    }

    await signIn("credentials", { email: form.email, password: form.password, redirect: false });
    router.push("/mypage?welcome=true");
  };

  return (
    <div className="min-h-screen bg-[#09090b] flex items-center justify-center p-4 py-12">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center">
              <span className="text-white text-sm font-bold">복</span>
            </div>
            <span className="text-lg font-semibold text-zinc-100">복지알리미</span>
          </Link>
          <p className="text-zinc-600 text-sm mt-3">무료로 가입하고 맞춤 알림을 받으세요</p>
        </div>

        <div className="rounded-2xl p-7 space-y-5"
          style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" }}>

          {/* Google */}
          <button
            onClick={() => signIn("google", { callbackUrl: "/mypage" })}
            className="w-full flex items-center justify-center gap-3 py-2.5 rounded-xl text-sm font-medium text-zinc-300 hover:text-white hover:bg-white/[0.07] transition-all"
            style={{ border: "1px solid rgba(255,255,255,0.09)" }}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
            </svg>
            Google로 가입하기
          </button>

          <div className="flex items-center gap-3">
            <div className="flex-1 h-px bg-white/[0.06]" />
            <span className="text-xs text-zinc-700">또는 이메일로 가입</span>
            <div className="flex-1 h-px bg-white/[0.06]" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            {[
              { label: "이메일 *", name: "email", type: "email", placeholder: "your@email.com" },
              { label: "이름 *",   name: "name",  type: "text",  placeholder: "홍길동" },
            ].map((f) => (
              <div key={f.name}>
                <label className="block text-xs font-medium text-zinc-500 mb-1.5">{f.label}</label>
                <input type={f.type} name={f.name} value={form[f.name as keyof typeof form]}
                  onChange={handleChange} required placeholder={f.placeholder}
                  className={inputClass} style={inputStyle} />
              </div>
            ))}

            <div>
              <label className="block text-xs font-medium text-zinc-500 mb-1.5">비밀번호 * (8자 이상)</label>
              <input type="password" name="password" value={form.password} onChange={handleChange}
                required placeholder="••••••••" className={inputClass} style={inputStyle} />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-500 mb-1.5">비밀번호 확인 *</label>
              <input type="password" name="passwordConfirm" value={form.passwordConfirm} onChange={handleChange}
                required placeholder="••••••••" className={inputClass} style={inputStyle} />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-500 mb-1.5">
                전화번호 <span className="text-zinc-700">(선택 — SMS 알림용)</span>
              </label>
              <input type="tel" name="phone" value={form.phone} onChange={handleChange}
                placeholder="01012345678" className={inputClass} style={inputStyle} />
            </div>

            {error && (
              <p className="text-xs text-red-400 px-3 py-2.5 rounded-xl"
                style={{ background: "rgba(239,68,68,0.10)", border: "1px solid rgba(239,68,68,0.20)" }}>
                {error}
              </p>
            )}

            <button type="submit" disabled={loading}
              className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors mt-1">
              {loading ? "가입 중..." : "무료 회원가입"}
            </button>
          </form>

          <p className="text-center text-xs text-zinc-600">
            이미 계정이 있으신가요?{" "}
            <Link href="/auth/login" className="text-blue-400 hover:text-blue-300 transition-colors">
              로그인
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
