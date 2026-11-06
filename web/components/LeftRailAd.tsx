"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import AdSlot from "./AdSlot";
import { isAllowed } from "@/lib/ad-policy";
import { useAdsSuppressed } from "@/lib/ad-suppress";

/**
 * 왼쪽 고정 사이드바 광고 (데스크탑 전용)
 *
 * - 본문 왼쪽 여백에 붙어 스크롤을 따라온다. 본문과 겹치면 안 되므로
 *   여백 폭을 재서 160px → 120px → 숨김 순으로 맞춘다.
 * - 숨길 때는 아예 렌더링하지 않는다 (display:none 광고는 정책 위반 + 폭 0 오류).
 */
const CONTENT_WIDTH: { test: (p: string) => boolean; width: number }[] = [
  { test: (p) => p === "/", width: 1120 },
  { test: (p) => p.startsWith("/calculator/"), width: 672 }, // max-w-2xl
  { test: (p) => p === "/glossary" || p === "/latest", width: 768 }, // max-w-3xl (latest 는 5xl 이지만 레일 공간 넉넉)
  { test: () => true, width: 1024 }, // max-w-5xl 페이지들
];
const GAP = 20;
/** 거터 폭에 따라 고를 레일 폭 — 넓은 순. 300×600 은 단가가 높고, 120×600 은 채움이 약해 뺐다 */
const RAIL_WIDTHS = [300, 160];

export default function LeftRailAd() {
  const pathname = usePathname() || "/";
  const [rail, setRail] = useState<{ width: number; left: number } | null>(null);
  const suppressed = useAdsSuppressed();
  const allowed = isAllowed(pathname, "side") && !suppressed;
  const contentWidth = CONTENT_WIDTH.find((c) => c.test(pathname))!.width;

  useEffect(() => {
    if (!allowed) { setRail(null); return; }
    const measure = () => {
      const gutter = (window.innerWidth - contentWidth) / 2;
      const width = RAIL_WIDTHS.find((w) => gutter >= w + GAP * 2) ?? 0;
      setRail(width ? { width, left: Math.max(GAP, gutter - width - GAP) } : null);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [allowed, contentWidth]);

  if (!rail) return null;
  return (
    <div className="left-rail-ad" style={{ left: rail.left, width: rail.width }} aria-label="광고">
      <span className="left-rail-label">광고</span>
      {/* 크기·경로가 바뀌면 새 광고 단위로 다시 요청 */}
      <AdSlot key={`${pathname}-${rail.width}`} slot="sidebar-sticky" size={{ width: rail.width, height: 600 }} />
    </div>
  );
}
