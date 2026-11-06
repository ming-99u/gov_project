"use client";

import { usePathname } from "next/navigation";
import AdSlot from "./AdSlot";
import { isAllowed, type AdSurface } from "@/lib/ad-policy";
import { useAdsSuppressed } from "@/lib/ad-suppress";

type SlotName = React.ComponentProps<typeof AdSlot>["slot"];

/**
 * 경로 정책을 통과할 때만 광고를 그린다.
 * 레이아웃처럼 전역에 놓이는 광고가 개별 페이지 사정을 모른 채
 * 뜨는 것을 막기 위한 게이트.
 */
export default function AdGate({
  surface,
  slot,
  className,
}: {
  surface: AdSurface;
  slot: SlotName;
  className?: string;
}) {
  const pathname = usePathname() || "/";
  const suppressed = useAdsSuppressed();
  if (suppressed || !isAllowed(pathname, surface)) return null;
  return <AdSlot slot={slot} className={className} />;
}
