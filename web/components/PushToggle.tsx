"use client";

import { Button } from "@astryxdesign/core/Button";
import { Banner } from "@astryxdesign/core/Banner";
import { Text } from "@astryxdesign/core/Text";
import { useCallback, useEffect, useState } from "react";

/** base64url VAPID 공개키 → Uint8Array (푸시 API 요구 형식) */
function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

type State = "loading" | "unsupported" | "denied" | "off" | "on" | "working";

export default function PushToggle() {
  const [state, setState] = useState<State>("loading");
  const [error, setError] = useState<string | null>(null);

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !publicKey
    ) {
      setState("unsupported");
      return;
    }
    if (Notification.permission === "denied") {
      setState("denied");
      return;
    }
    // 새 배포 직후처럼 서비스 워커가 바뀌는 중이면 응답이 늦거나 멈출 때가 있다 → 4초 넘으면 '꺼짐'으로 보여준다
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) setState((s) => (s === "loading" ? "off" : s));
    }, 4000);
    navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => setState(sub ? "on" : "off"))
      .catch(() => setState("unsupported"))
      .finally(() => {
        settled = true;
        clearTimeout(timer);
      });
    return () => clearTimeout(timer);
  }, [publicKey]);

  const enable = useCallback(async () => {
    setState("working");
    setError(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey!) as BufferSource,
      });
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      });
      if (!res.ok) throw new Error(`subscribe ${res.status}`);
      setState("on");
    } catch (e) {
      console.error("푸시 구독 실패:", e);
      setError("알림을 켜지 못했습니다. 잠시 후 다시 시도해주세요.");
      setState("off");
    }
  }, [publicKey]);

  const disable = useCallback(async () => {
    setState("working");
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch(`/api/push/subscribe?endpoint=${encodeURIComponent(sub.endpoint)}`, {
          method: "DELETE",
        });
        await sub.unsubscribe();
      }
      setState("off");
    } catch (e) {
      console.error("푸시 해제 실패:", e);
      setState("on");
    }
  }, []);

  if (state === "loading") {
    return <div className="skeleton-shimmer h-9 w-32 rounded-[var(--r-md)]" />;
  }

  if (state === "unsupported") {
    return (
      <Text as="p" display="block" color="secondary">
        이 브라우저는 웹 알림을 지원하지 않습니다. 이메일로 받아보세요.
      </Text>
    );
  }

  if (state === "denied") {
    return (
      <Text as="p" display="block" color="secondary">
        브라우저에서 알림이 차단돼 있습니다. 주소창 왼쪽 자물쇠 아이콘에서
        알림을 허용으로 바꾸면 켤 수 있습니다.
      </Text>
    );
  }

  return (
    <div className="space-y-2">
      <Button
        label={state === "working" ? "처리 중…" : state === "on" ? "브라우저 알림 끄기" : "브라우저 알림 켜기"}
        variant={state === "on" ? "secondary" : "primary"}
        onClick={state === "on" ? disable : enable}
        isDisabled={state === "working"}
      />
      {state === "on" && (
        <Text as="p" display="block" color="secondary">
          이 브라우저로 새 공고 알림을 받습니다.
        </Text>
      )}
      {error && <Banner status="error" title={error} />}
    </div>
  );
}
