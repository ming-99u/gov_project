"use client";

import { useEffect, useRef, useState } from "react";

interface AdSlotProps {
  slot: "post-top" | "post-mid" | "sidebar" | "grid" | "header-banner" | "footer-banner" | "sidebar-sticky";
  className?: string;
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

const SLOT_FORMATS: Record<AdSlotProps["slot"], { format: string; style: string }> = {
  "post-top":       { format: "auto",  style: "display:block" },
  "post-mid":       { format: "auto",  style: "display:block" },
  "sidebar":        { format: "auto",  style: "display:block" },
  "grid":           { format: "fluid", style: "display:block" },
  "header-banner":  { format: "auto",  style: "display:block;width:100%" },
  "footer-banner":  { format: "auto",  style: "display:block;width:100%" },
  "sidebar-sticky": { format: "auto",  style: "display:block" },
};

// 항상 뷰포트 상단에 있는 슬롯은 즉시 로드
const EAGER_SLOTS = new Set<AdSlotProps["slot"]>(["post-top", "header-banner"]);

export default function AdSlot({ slot, className }: AdSlotProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = useState(() => EAGER_SLOTS.has(slot));
  const adClientId = process.env.NEXT_PUBLIC_ADSENSE_ID;

  // 폴드 아래 슬롯은 Intersection Observer로 지연 로딩
  useEffect(() => {
    if (EAGER_SLOTS.has(slot)) return;
    if (!containerRef.current) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      {
        rootMargin: "200px 0px", // 뷰포트 200px 전에 미리 로드 → CLS 방지
        threshold: 0,
      }
    );

    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [slot]);

  // 뷰포트 진입 후 광고 push
  useEffect(() => {
    if (!isVisible || !containerRef.current) return;
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ((window as any).adsbygoogle = (window as any).adsbygoogle || []).push({});
    } catch {
      // 개발환경 또는 광고 차단 시 무시
    }
  }, [isVisible]);

  if (!adClientId) return null;

  const config = SLOT_FORMATS[slot];

  return (
    <div ref={containerRef} className={`overflow-hidden ${className || ""}`}>
      {isVisible && (
        <ins
          className="adsbygoogle"
          style={{ display: config.style as React.CSSProperties["display"] }}
          data-ad-client={adClientId}
          data-ad-slot={SLOT_IDS[slot]}
          data-ad-format={config.format}
          data-full-width-responsive="true"
        />
      )}
    </div>
  );
}
