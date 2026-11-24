"use client";

import { useEffect, useRef, useState } from "react";
import BookmarkButton from "./BookmarkButton";
import TrackedLink from "./TrackedLink";

/**
 * 휴대폰 하단 고정 '신청·찜' 바 — 제목 카드(#post-header)가 화면 밖으로 나간 뒤에만 보인다.
 * 하단 메뉴(.mobile-nav) 위에 얹히고(겹치지 않게 bottom 을 메뉴 높이만큼 띄움), 넓은 화면은 사이드바가 있으니 숨긴다.
 * 앵커 광고와 겹칠 수 있는 자리라 애드센스 자동 광고(앵커)는 끈 상태를 유지한다 (lib/ad-policy.ts).
 *
 * 바가 떠 있는 동안에는 body 아래 여백을 (하단 메뉴 + 바) 높이만큼 늘린다 —
 * 예전에는 body{padding-bottom:76px} 하나로 메뉴만 계산해 두어서, 바가 뜨면
 * 페이지 끝 푸터 마지막 줄이 바 아래로 7px 가려졌다.
 */
export default function StickyApplyBar({
  href, label, dday, programId, name, slug, color,
}: { href: string | null; label: string; dday: string | null; programId?: string; name: string; slug: string; color: string }) {
  const [show, setShow] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = document.getElementById("post-header");
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setShow(!e.isIntersecting && e.boundingClientRect.top < 0), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // 바가 실제로 그려진 뒤 높이를 재서 본문 아래 여백을 확보한다 (측정값이라 폰트·버튼 높이가 달라져도 맞는다)
  useEffect(() => {
    const bar = barRef.current;
    if (!show || !bar) return;
    const prev = document.body.style.paddingBottom;
    const apply = () => {
      const nav = document.querySelector<HTMLElement>(".mobile-nav");
      const navH = nav && getComputedStyle(nav).display !== "none" ? nav.getBoundingClientRect().height : 0;
      const barH = bar.getBoundingClientRect().height;
      if (barH > 0) document.body.style.paddingBottom = `${Math.ceil(navH + barH + 12)}px`;
    };
    apply();
    window.addEventListener("resize", apply);
    return () => {
      window.removeEventListener("resize", apply);
      document.body.style.paddingBottom = prev;
    };
  }, [show]);

  if (!show || (!href && !programId)) return null;
  return (
    <div ref={barRef} className="mobile-cta lg:hidden" role="region" aria-label="신청·찜">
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
