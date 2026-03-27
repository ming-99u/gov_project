"use client";

import { useEffect, useRef } from "react";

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

export default function AdSlot({ slot, className }: AdSlotProps) {
  const adRef = useRef<HTMLDivElement>(null);
  const adClientId = process.env.NEXT_PUBLIC_ADSENSE_ID;

  useEffect(() => {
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
    <div ref={adRef} className={`overflow-hidden ${className || ""}`}>
      <ins
        className="adsbygoogle"
        style={{ display: config.style as React.CSSProperties["display"] }}
        data-ad-client={adClientId}
        data-ad-slot={SLOT_IDS[slot]}
        data-ad-format={config.format}
        data-full-width-responsive="true"
      />
    </div>
  );
}
