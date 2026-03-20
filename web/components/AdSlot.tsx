"use client";

import { useEffect, useRef } from "react";

interface AdSlotProps {
  slot: "post-top" | "post-mid" | "sidebar" | "grid";
  className?: string;
}

const SLOT_FORMATS: Record<AdSlotProps["slot"], { format: string; style: string }> = {
  "post-top": { format: "auto", style: "display:block" },
  "post-mid": { format: "auto", style: "display:block" },
  sidebar: { format: "auto", style: "display:block" },
  grid: { format: "fluid", style: "display:block" },
};

export default function AdSlot({ slot, className }: AdSlotProps) {
  const adRef = useRef<HTMLDivElement>(null);
  const adClientId = process.env.NEXT_PUBLIC_ADSENSE_ID;

  useEffect(() => {
    // AdSense 스크립트가 로드된 후 광고 초기화
    if (adRef.current && typeof window !== "undefined") {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ((window as any).adsbygoogle = (window as any).adsbygoogle || []).push({});
      } catch {
        // AdSense 미로드 환경에서는 무시
      }
    }
  }, []);

  if (!adClientId) return null;

  const config = SLOT_FORMATS[slot];

  return (
    <div ref={adRef} className={`my-4 overflow-hidden ${className || ""}`}>
      <ins
        className="adsbygoogle"
        style={{ display: config.style as React.CSSProperties["display"] }}
        data-ad-client={adClientId}
        data-ad-slot={slot}
        data-ad-format={config.format}
        data-full-width-responsive="true"
      />
    </div>
  );
}
