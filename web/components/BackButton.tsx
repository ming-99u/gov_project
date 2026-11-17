"use client";

import { useRouter } from "next/navigation";
import { prevInAppPath } from "@/components/RouteTracker";

/**
 * 뒤로가기.
 * fallback 을 주면: 직전 화면이 사이트 안이면 뒤로, 아니면(주소로 바로 들어옴 등) fallback 으로 이동 — 사이트 밖으로 나가지 않게.
 * fallback 이 없으면 브라우저 뒤로가기 그대로.
 */
export default function BackButton({ fallback, className = "mb-6" }: { fallback?: string; className?: string }) {
  const router = useRouter();
  const onClick = () => {
    if (fallback && !prevInAppPath()) router.push(fallback);
    else router.back();
  };
  return (
    <button
      type="button"
      onClick={onClick}
      className={`-my-[11px] inline-flex min-h-[44px] items-center gap-1.5 text-sm text-[var(--text-muted)] hover:text-[var(--text)] ${className}`}
    >
      ← 뒤로가기
    </button>
  );
}
