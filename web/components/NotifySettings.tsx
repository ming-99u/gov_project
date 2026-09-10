"use client";

import { useEffect, useState } from "react";
import PushToggle from "./PushToggle";

export default function NotifySettings() {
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
    <div className="card p-5 sm:p-6">
      <div className="section-head">
        <h2>알림 받기</h2>
      </div>

      <p className="mb-5 text-[12.5px] leading-relaxed text-[var(--text-muted)]">
        저장한 조건에 <b className="text-[var(--text)]">확실히 해당하는</b> 새 공고만 알려드립니다.
        하루 최대 3건까지만 보내며, 같은 사업은 다시 보내지 않습니다.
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
