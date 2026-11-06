"use client";

import { useEffect, useRef } from "react";
import { adsSuppressed } from "@/lib/ad-suppress";
import { track } from "@/lib/track";

/**
 * 지면별 슬롯 — 애드센스 단위와 1:1 (2026-11-06 생성, 전부 반응형 디스플레이).
 * 지면마다 단위가 달라 '광고 단위별' 보고서만으로 어느 자리가 벌고 어느 자리가 안 채워지는지 보인다.
 * 옛 단위 gov-post-mid(8093012621)·gov-grid(5304999507)는 더 쓰지 않는다 (대시보드에서 보관 처리해도 됨).
 */
export type AdSlotName =
  | "post-mid"        // 상세 본문 중간
  | "post-guide"      // 상세 해설 아래
  | "post-related"    // 상세 관련 사업 사이
  | "calc-mid"        // 계산기 결과 ↔ 해설 사이
  | "calc-guide"      // 계산기 해설 중간 (사례 ↔ 달라진 점)
  | "list-feed"       // 홈·분야·지역·latest 목록 안
  | "glossary-mid"    // 용어 사전 중간
  | "footer-banner"
  | "sidebar-sticky";

interface AdSlotProps {
  slot: AdSlotName;
  className?: string;
  /** 고정 크기 광고(예: 왼쪽 사이드바 160×600). 없으면 반응형 */
  size?: { width: number; height: number };
}

const SLOT_IDS: Record<AdSlotName, string> = {
  "post-mid":       "2313187506",
  "post-guide":     "1000105833",
  "post-related":   "9458226537",
  "calc-mid":       "8280876238",
  "calc-guide":     "6342922699",
  "list-feed":      "8440658335",
  "glossary-mid":   "5518981529",
  "footer-banner":  "5696015195",
  "sidebar-sticky": "2921678048",
};

// 전부 반응형 auto. (목록은 예전에 fluid 였는데 인피드 layout-key 가 없어 자주 unfilled 로 돌아왔다)
const SLOT_FORMAT = "auto";

export default function AdSlot({ slot, className, size }: AdSlotProps) {
  const pushed = useRef(false);
  const insRef = useRef<HTMLModElement>(null);
  const adClientId = process.env.NEXT_PUBLIC_ADSENSE_ID;

  // 애드센스가 data-ad-status 를 붙이면 지면별 채움률 이벤트를 보낸다 (클릭은 iframe 밖에서 볼 수 없다)
  useEffect(() => {
    const el = insRef.current;
    if (!el || !adClientId) return;
    const report = () => {
      const status = el.getAttribute("data-ad-status");
      if (status === "filled" || status === "unfilled") {
        track("ad_status", { slot, status });
        return true;
      }
      return false;
    };
    if (report()) return;
    const mo = new MutationObserver(() => { if (report()) mo.disconnect(); });
    mo.observe(el, { attributes: true, attributeFilter: ["data-ad-status"] });
    return () => mo.disconnect();
  }, [adClientId, slot]);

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
        ref={insRef}
        className="adsbygoogle"
        style={style}
        data-ad-client={adClientId}
        data-ad-slot={SLOT_IDS[slot]}
        {...(size
          ? {}
          : { "data-ad-format": SLOT_FORMAT, "data-full-width-responsive": "true" })}
      />
    </div>
  );
}
