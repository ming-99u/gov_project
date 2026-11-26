"use client";

import { useEffect, useState } from "react";
import PushToggle from "./PushToggle";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";

/** 알림 받는 방법 (찜·알림 화면) — 이메일 members.email_notify · 브라우저 알림 push_subscriptions */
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
    <Card elevation="low" padding={5}>
      <Heading level={3} accessibilityLevel={2}>알림 받는 방법</Heading>

      <Text as="p" display="block" size="sm" color="secondary" className="mb-4 mt-1.5">
        찜한 지원 마감 알림과 내 조건에 맞는 새 지원 알림을 받을 방법이에요. 새 지원은 하루 최대 3건, 같은 사업은 다시 보내지 않아요.
      </Text>

      <div className="space-y-5">
        {/* 이메일 */}
        <div>
          <div className="rule-label mb-2.5">이메일</div>
          {email ? (
            <Switch label={`${email} 으로 받기`} value={emailNotify} onChange={toggleEmail} />
          ) : (
            <Text as="p" display="block" color="secondary">
              등록된 이메일이 없습니다. 소셜 가입에서 이메일 제공에 동의하지 않은
              경우에 이렇게 보여요. 브라우저 알림으로 받아보세요.
            </Text>
          )}
        </div>

        {/* 웹푸시 */}
        <div>
          <div className="rule-label mb-2.5">브라우저 알림</div>
          <PushToggle />
        </div>
      </div>
    </Card>
  );
}
