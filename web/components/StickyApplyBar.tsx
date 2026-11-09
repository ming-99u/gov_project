"use client";

import { useEffect, useState } from "react";
import BookmarkButton from "./BookmarkButton";
import TrackedLink from "./TrackedLink";

/**
 * 휴대폰 하단 고정 '신청·찜' 바 — 제목 카드(#post-header)가 화면 밖으로 나간 뒤에만 보인다.
 * 하단 메뉴(.mobile-nav) 위에 얹히고(겹치지 않게 bottom 을 메뉴 높이만큼 띄움), 넓은 화면은 사이드바가 있으니 숨긴다.
 * 앵커 광고와 겹칠 수 있는 자리라 애드센스 자동 광고(앵커)는 끈 상태를 유지한다 (lib/ad-policy.ts).
 */
export default function StickyApplyBar({
  href, label, dday, programId, name, slug, color,
}: { href: string | null; label: string; dday: string | null; programId?: string; name: string; slug: string; color: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const el = document.getElementById("post-header");
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setShow(!e.isIntersecting && e.boundingClientRect.top < 0), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  if (!show || (!href && !programId)) return null;
  return (
    <div className="mobile-cta lg:hidden" role="region" aria-label="신청·찜">
      {dday && <span className="mobile-cta-dday" style={{ color }}>{dday}</span>}
      {programId && <BookmarkButton programId={programId} name={name} size="sm" />}
      {href && (
        <TrackedLink event="official_click" params={{ slug, place: "sticky" }} href={href} target="_blank" rel="noopener noreferrer"
          className="mobile-cta-apply" style={{ backgroundColor: color }}>
          {label}
        </TrackedLink>
      )}
    </div>
  );
}
