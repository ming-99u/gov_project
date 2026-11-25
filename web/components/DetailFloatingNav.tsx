"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * 상세 페이지 왼쪽 아래에 붙어 따라오는 이동 버튼 3개 — 맨 위 · 맨 밑 · 뒤로.
 *
 * - 휴대폰 하단 메뉴(.mobile-nav)와 신청 바(.mobile-cta)를 가리지 않도록 그 위로 띄운다.
 *   신청 바는 스크롤하면 나타났다 사라지므로, 화면에 있는 동안의 위쪽 위치를 재서 자리를 옮긴다.
 * - 넓은 화면에서는 본문(64rem) 바깥 왼쪽 여백에 붙는다 (globals.css .detail-float-nav).
 * - 뒤로: 브라우저 기록이 있으면 그 화면으로, 없으면(주소로 바로 들어옴) 홈으로 — 사이트 밖으로 나가지 않게.
 */
export default function DetailFloatingNav() {
  const router = useRouter();
  // 하단에서 띄울 높이(px). 0 이면 CSS 기본값을 쓴다(넓은 화면).
  const [lift, setLift] = useState(0);
  const queued = useRef(false);

  useEffect(() => {
    // 요소의 위쪽 끝이 화면 아래에서 몇 px 떨어져 있는지 — fixed 요소라 화면 기준 그대로 계산된다
    const occupied = (selector: string) => {
      const el = document.querySelector<HTMLElement>(selector);
      if (!el || getComputedStyle(el).display === "none") return 0;
      const rect = el.getBoundingClientRect();
      return rect.height > 0 ? window.innerHeight - rect.top : 0;
    };
    const measure = () => {
      setLift(Math.max(0, Math.ceil(Math.max(occupied(".mobile-nav"), occupied(".mobile-cta")))));
    };
    const schedule = () => {
      if (queued.current) return;
      queued.current = true;
      requestAnimationFrame(() => {
        queued.current = false;
        measure();
      });
    };
    measure();
    // 신청 바가 붙었다 떨어졌다 하는 것을 지켜본다 (속성 변화는 보지 않는다 — 레이아웃 읽기를 줄이려고)
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", schedule);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", schedule);
    };
  }, []);

  const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scrollTo = (top: number) => window.scrollTo({ top, behavior: reduced() ? "auto" : "smooth" });

  const back = () => {
    if (window.history.length > 1) router.back();
    else router.push("/");
  };

  const button = "flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]";

  return (
    <div
      className="detail-float-nav flex flex-col gap-0.5 rounded-full border border-[var(--border)] bg-white/90 p-1 shadow-lg backdrop-blur"
      style={lift ? { bottom: `${lift + 8}px` } : undefined}
      role="group"
      aria-label="페이지 이동"
    >
      <button type="button" className={button} onClick={() => scrollTo(0)} aria-label="맨 위로 가기" title="맨 위로">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 19V5M5 12l7-7 7 7" />
        </svg>
      </button>
      <button type="button" className={button} onClick={() => scrollTo(document.documentElement.scrollHeight)} aria-label="맨 밑으로 가기" title="맨 밑으로">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 5v14M5 12l7 7 7-7" />
        </svg>
      </button>
      <button type="button" className={button} onClick={back} aria-label="뒤로 가기" title="뒤로 가기">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M19 12H5M12 19l-7-7 7-7" />
        </svg>
      </button>
    </div>
  );
}
