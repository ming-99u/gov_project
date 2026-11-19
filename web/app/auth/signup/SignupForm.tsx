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

export default function SignupForm({ enabled }: { enabled: ProviderId[] }) {
  const router = useRouter();
  // 가입 전에 있던 화면 (예: AI 상담에서 가입하러 옴) — 환영 창 "나중에 하기"가 여기로 돌려보낸다
  const next = safeRedirect(useSearchParams().get("callbackUrl"));
  const [form, setForm] = useState({ email: "", name: "", password: "", passwordConfirm: "", phone: "" });
  // 개인정보를 받는 시점의 동의 — 약관·개인정보 수집은 필수, 알림 수신은 선택 (서버도 같은 조건으로 검사한다)
  const [agree, setAgree] = useState({ terms: false, privacy: false, marketing: false });
  const allRequired = agree.terms && agree.privacy;
  const toggleAll = (on: boolean) => setAgree({ terms: on, privacy: on, marketing: on });
  const [error, setError]     = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (form.password !== form.passwordConfirm) { setError("비밀번호가 일치하지 않습니다"); return; }
    if (form.password.length < 8) { setError("비밀번호는 8자 이상이어야 합니다"); return; }
    if (!allRequired) { setError("이용약관과 개인정보 수집·이용에 동의해 주세요"); return; }

    setLoading(true);
    const res = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: form.email, name: form.name || undefined, password: form.password, phone: form.phone || undefined,
        agreeTerms: agree.terms, agreePrivacy: agree.privacy, agreeMarketing: agree.marketing,
      }),
    });

    if (!res.ok) {
      const data = await res.json();
      setError(data.error || "회원가입에 실패했습니다");
      setLoading(false);
      return;
    }

    await signIn("credentials", { email: form.email, password: form.password, redirect: false });
    router.push(`/mypage?welcome=true${next !== "/" ? `&next=${encodeURIComponent(next)}` : ""}`);
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-4 py-12">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-2 group">
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] text-sm font-extrabold text-white" style={{ background: "var(--accent)" }} aria-hidden="true">복</span>
            <span className="text-lg font-semibold text-[var(--text)] group-hover:text-[var(--accent-dark)] transition-colors">복지알리미</span>
          </Link>
          <h1 className="text-[var(--text-muted)] text-sm mt-3 font-normal">무료로 가입하고 맞춤 알림을 받으세요</h1>
        </div>

        <div className="bg-white rounded-2xl p-7 space-y-5 border border-[var(--border)] shadow-xs">

          <SocialButtons enabled={enabled} callbackUrl={next === "/" ? "/me" : next} />
          {enabled.length > 0 && (
            <p className="text-[13px] leading-relaxed text-[var(--text-subtle)] -mt-2">
              소셜 계정으로 시작하면 <Link href="/terms" className="underline underline-offset-2">이용약관</Link>과{" "}
              <Link href="/privacy" className="underline underline-offset-2">개인정보처리방침</Link>에 동의한 것으로 봐요.
            </p>
          )}

          {enabled.length > 0 && (
            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-[var(--border)]" />
              <span className="text-xs text-[var(--text-subtle)]">또는 이메일로 가입</span>
              <div className="h-px flex-1 bg-[var(--border)]" />
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            {[
              { label: "이메일 *", name: "email", type: "email", placeholder: "your@email.com", required: true, auto: "email" },
              { label: "이름",     name: "name",  type: "text",  placeholder: "알림에서 부를 이름 (선택)", required: false, auto: "name" },
            ].map((f) => (
              <div key={f.name}>
                <label htmlFor={`signup-${f.name}`} className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">{f.label}</label>
                <input id={`signup-${f.name}`} autoComplete={f.auto} type={f.type} name={f.name} value={form[f.name as keyof typeof form]}
                  onChange={handleChange} required={f.required} placeholder={f.placeholder} maxLength={50}
                  className={inputClass} />
              </div>
            ))}

            <div>
              <label htmlFor="signup-password" className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">비밀번호 * (8자 이상)</label>
              <input id="signup-password" autoComplete="new-password" type="password" name="password" value={form.password} onChange={handleChange}
                required placeholder="••••••••" className={inputClass} />
            </div>
            <div>
              <label htmlFor="signup-confirm" className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">비밀번호 확인 *</label>
              <input id="signup-confirm" autoComplete="new-password" type="password" name="passwordConfirm" value={form.passwordConfirm} onChange={handleChange}
                required placeholder="••••••••" className={inputClass} />
            </div>
            <div>
              <label htmlFor="signup-phone" className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
                전화번호 <span className="text-[var(--text-subtle)] font-normal">(선택 — 문자 알림은 준비 중이에요)</span>
              </label>
              <input id="signup-phone" autoComplete="tel" type="tel" name="phone" value={form.phone} onChange={handleChange}
                placeholder="01012345678" className={inputClass} />
            </div>

            <fieldset className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2 text-[14px]">
              <legend className="sr-only">약관 동의</legend>
              <label className="flex items-center gap-2 font-semibold text-[var(--text)] cursor-pointer">
                <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]"
                  checked={agree.terms && agree.privacy && agree.marketing}
                  onChange={(e) => toggleAll(e.target.checked)} />
                모두 동의해요
              </label>
              <div className="h-px bg-[var(--border)]" />
              <label className="flex items-center gap-2 text-[var(--text-muted)] cursor-pointer">
                <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={agree.terms}
                  onChange={(e) => setAgree((a) => ({ ...a, terms: e.target.checked }))} />
                <span>[필수] <Link href="/terms" target="_blank" className="underline underline-offset-2">이용약관</Link>에 동의해요</span>
              </label>
              <label className="flex items-center gap-2 text-[var(--text-muted)] cursor-pointer">
                <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={agree.privacy}
                  onChange={(e) => setAgree((a) => ({ ...a, privacy: e.target.checked }))} />
                <span>[필수] <Link href="/privacy" target="_blank" className="underline underline-offset-2">개인정보 수집·이용</Link>에 동의해요 (만 14세 이상)</span>
              </label>
              <label className="flex items-center gap-2 text-[var(--text-muted)] cursor-pointer">
                <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={agree.marketing}
                  onChange={(e) => setAgree((a) => ({ ...a, marketing: e.target.checked }))} />
                <span>[선택] 새 지원·마감 알림을 이메일로 받을게요</span>
              </label>
            </fieldset>

            {error && (
              <p className="text-xs text-[var(--danger)] px-3 py-2.5 rounded-xl bg-[var(--danger-soft)] border border-[var(--danger-border)]">
                {error}
              </p>
            )}

            <button type="submit" disabled={loading || !allRequired}
              className="w-full py-3 bg-[var(--text)] hover:bg-[var(--text)] text-white rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors shadow-xs mt-1">
              {loading ? "가입 중..." : "무료 회원가입"}
            </button>
          </form>

          <p className="text-center text-xs text-[var(--text-muted)]">
            이미 계정이 있으신가요?{" "}
            <Link href={`/auth/login${next === "/" ? "" : `?callbackUrl=${encodeURIComponent(next)}`}`} className="text-[var(--accent-dark)] hover:text-[var(--accent-dark)] font-medium transition-colors">
              로그인
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
