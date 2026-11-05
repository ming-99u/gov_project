"use client";

import { useEffect, useState } from "react";
import PushToggle from "./PushToggle";

/** compact: 찜·알림 화면처럼 작은 제목의 칸 / 기본: 맞춤 혜택 화면의 큰 카드 */
export default function NotifySettings({ compact = false }: { compact?: boolean }) {
  const [email, setEmail] = useState<string | null>(null);
  const [emailNotify, setEmailNotify] = useState(true);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    fetch("/api/notify-prefs")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setEmail(d.email ?? null);
          setEmailNotify(d.emailNotify ?? true);
        }
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, []);

  const toggleEmail = async (next: boolean) => {
    setEmailNotify(next);
    try {
      await fetch("/api/notify-prefs", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emailNotify: next }),
      });
    } catch (e) {
      console.error("알림 설정 저장 실패:", e);
      setEmailNotify(!next);
    }
  };

  if (!loaded) return <div className="skeleton-shimmer h-24 w-full rounded-[var(--r-lg)]" />;

  return (
    <div className={compact ? "rounded-2xl border border-[var(--border)] bg-white p-5 shadow-sm" : "card p-5 sm:p-6"}>
      {compact ? (
        <h2 className="mb-1.5 text-sm font-semibold text-[var(--text)]">알림 받는 방법</h2>
      ) : (
        <div className="section-head">
          <h2>알림 받기</h2>
        </div>
      )}

      <p className={compact ? "mb-4 text-xs leading-relaxed text-[var(--text-subtle)]" : "mb-5 text-[12.5px] leading-relaxed text-[var(--text-muted)]"}>
        찜한 지원 마감 알림과 내 조건에 맞는 새 지원 알림을 받을 방법이에요. 새 지원은 하루 최대 3건, 같은 사업은 다시 보내지 않아요.
      </p>

      <div className="space-y-5">
        {/* 이메일 */}
        <div>
          <div className="rule-label mb-2.5">이메일</div>
          {email ? (
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={emailNotify}
                onChange={(e) => toggleEmail(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
              />
              <span className="text-[13px] leading-relaxed text-[var(--text)]">
                {email} 으로 받기
              </span>
            </label>
          ) : (
            <p className="text-[12px] leading-relaxed text-[var(--text-subtle)]">
              등록된 이메일이 없습니다. 카카오로 가입하면서 이메일 제공에 동의하지
              않으신 경우입니다. 브라우저 알림으로 받아보세요.
            </p>
          )}
        </div>

        {/* 웹푸시 */}
        <div>
          <div className="rule-label mb-2.5">브라우저 알림</div>
          <PushToggle />
        </div>
      </div>
    </div>
  );
}
