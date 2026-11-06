"use client";

import { useEffect, useRef } from "react";
import { adsSuppressed } from "@/lib/ad-suppress";

interface AdSlotProps {
  slot: "post-top" | "post-mid" | "sidebar" | "grid" | "header-banner" | "footer-banner" | "sidebar-sticky";
  className?: string;
  /** 고정 크기 광고(예: 왼쪽 사이드바 160×600). 없으면 반응형 */
  size?: { width: number; height: number };
}

const SLOT_IDS: Record<AdSlotProps["slot"], string> = {
  "post-top":       "1719175963",
  "post-mid":       "8093012621",
  "sidebar":        "2921678048",
  "grid":           "5304999507",
  "header-banner":  "1768378479",
  "footer-banner":  "5696015195",
  "sidebar-sticky": "2921678048",
};

const SLOT_FORMATS: Record<AdSlotProps["slot"], string> = {
  "post-top":       "auto",
  "post-mid":       "auto",
  "sidebar":        "auto",
  "grid":           "auto",   // fluid 는 인피드 layout-key 가 있어야 채워진다 — 디스플레이 단위면 auto
  "header-banner":  "auto",
  "footer-banner":  "auto",
  "sidebar-sticky": "auto",
};

export default function AdSlot({ slot, className, size }: AdSlotProps) {
  const pushed = useRef(false);
  const adClientId = process.env.NEXT_PUBLIC_ADSENSE_ID;

  useEffect(() => {
    if (pushed.current || !adClientId) return;
    // 한 프레임 미뤄서 요청한다 — 그 사이 페이지가 <NoAds /> 로 광고를 거두면
    // 이 슬롯은 사라지고(cleanup) 광고 요청도 나가지 않는다.
    const id = requestAnimationFrame(() => {
      if (pushed.current || adsSuppressed()) return;
      pushed.current = true;
      try {
        const w = window as unknown as { adsbygoogle?: unknown[] };
        (w.adsbygoogle = w.adsbygoogle || []).push({});
      } catch {
        // AdSense 미로드 환경에서는 무시
      }
    });
    return () => cancelAnimationFrame(id);
  }, [adClientId]);

  if (!adClientId) return null;

  // 예전에는 "display:block;width:100%" 문자열을 display 값 하나로 넘겨
  // <ins> 가 inline(폭 0)으로 렌더링 → 광고가 채워지지 않았다. 스타일 객체로 명시한다.
  const style: React.CSSProperties = size
    ? { display: "inline-block", width: size.width, height: size.height }
    : { display: "block", width: "100%" };

  return (
    <div className={`ad-slot overflow-hidden ${className || ""}`}>
      <ins
        className="adsbygoogle"
        style={style}
        data-ad-client={adClientId}
        data-ad-slot={SLOT_IDS[slot]}
        {...(size
          ? {}
          : { "data-ad-format": SLOT_FORMATS[slot], "data-full-width-responsive": "true" })}
      />
    </div>
  );
}
