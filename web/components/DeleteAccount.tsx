"use client";

/**
 * 회원 탈퇴 — 찜·알림 화면 맨 아래.
 * 펼치면 지워지는 항목을 보여 주고, '탈퇴'를 직접 입력해야 버튼이 켜진다.
 */
import { useState } from "react";
import Link from "next/link";
import { signOut } from "next-auth/react";

const CONFIRM_WORD = "탈퇴"; // app/api/account/route.ts 와 같은 값

export default function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: typed.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "탈퇴하지 못했어요");
      // 브라우저에 남은 찜·조건도 함께 지운다
      try {
        Object.keys(localStorage).filter((k) => k.startsWith("bokji.")).forEach((k) => localStorage.removeItem(k));
      } catch { /* 저장소를 못 쓰면 건너뜀 */ }
      await signOut({ callbackUrl: "/" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "탈퇴하지 못했어요");
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div className="pt-6 text-center">
        <button type="button" onClick={() => setOpen(true)} className="text-xs text-[var(--text-subtle)] underline underline-offset-2 hover:text-[var(--text-muted)]">
          회원 탈퇴
        </button>
      </div>
    );
  }

  return (
    <section className="rounded-2xl border border-[var(--danger-border)] bg-white p-5 shadow-sm" aria-labelledby="delete-account-title">
      <h2 id="delete-account-title" className="text-sm font-semibold text-[var(--text)]">회원 탈퇴</h2>
      <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
        탈퇴하면 아래 정보가 <strong className="text-[var(--danger)]">바로 지워지고 되돌릴 수 없어요.</strong>
      </p>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-[var(--text-muted)]">
        <li>계정 정보 (이메일·이름·로그인 연결)</li>
        <li>맞춤 조건 (나이·지역·가구원 수·소득·해당 조건)</li>
        <li>찜한 지원과 알림 설정, 알림 보낸 기록</li>
        <li>브라우저 알림 구독, AI 이용 기록</li>
      </ul>
      <p className="mt-3 text-xs text-[var(--text-subtle)]">
        카카오·네이버·구글로 가입했다면 그 서비스의 &lsquo;연결된 앱&rsquo;에서도 연결을 끊을 수 있어요. 자세한 내용은{" "}
        <Link href="/privacy" className="underline">개인정보처리방침</Link>을 확인해 주세요.
      </p>

      <label className="mt-4 block text-xs font-medium text-[var(--text)]" htmlFor="delete-confirm">
        계속하려면 &lsquo;{CONFIRM_WORD}&rsquo;를 입력해 주세요
      </label>
      <input
        id="delete-confirm"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        autoComplete="off"
        className="mt-1.5 w-full rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm outline-none focus:border-[var(--danger)]"
        placeholder={CONFIRM_WORD}
      />
      {error && <p className="mt-2 text-xs text-[var(--danger)]" role="alert">{error}</p>}

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => { setOpen(false); setTyped(""); setError(null); }}
          className="flex-1 rounded-xl border border-[var(--border)] py-2.5 text-sm text-[var(--text-muted)] hover:bg-[var(--bg)]"
        >
          취소
        </button>
        <button
          type="button"
          onClick={submit}
          disabled={busy || typed.trim() !== CONFIRM_WORD}
          className="flex-1 rounded-xl bg-[var(--danger)] py-2.5 text-sm font-semibold text-white disabled:opacity-40"
        >
          {busy ? "처리 중…" : "탈퇴하기"}
        </button>
      </div>
    </section>
  );
}
