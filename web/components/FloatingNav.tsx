"use client";

import { Button } from "@astryxdesign/core/Button";
import { useEffect, useRef, useState } from "react";
import { useRouter, usePathname } from "next/navigation";

/**
 * 화면 왼쪽 아래에 붙어 따라오는 이동 버튼 3개 — 맨 위 · 맨 밑 · 뒤로.
 *
 * - 상세처럼 위아래로 긴 화면에서 쓴다. 사이트 공통으로 붙는 것은 SiteFloatingNav 가 맡는다.
 * - 휴대폰 하단 메뉴(.mobile-nav)와 신청 바(.mobile-cta)를 가리지 않도록 그 위로 띄운다.
 *   신청 바는 스크롤하면 나타났다 사라지므로, 화면에 있는 동안의 위쪽 위치를 재서 자리를 옮긴다.
 * - 넓은 화면에서는 본문 바깥 왼쪽 여백에 붙는다 (globals.css .page-float-nav).
 *   contentWidth 는 그 화면 본문의 최대 폭 — 같은 여백 계산을 쓰므로, 홈(70rem)처럼
 *   다른 화면(64rem)보다 본문이 넓으면 값을 함께 넓혀 줘야 버튼이 본문 위로 올라오지 않는다.
 * - 뒤로: 브라우저 기록이 있으면 그 화면으로. 없으면(주소로 바로 들어옴) 홈에서는 그대로 머물고,
 *   다른 화면에서는 홈으로 — 사이트 밖으로 나가지 않게.
 */
export default function FloatingNav({ contentWidth = "64rem" }: { contentWidth?: string }) {
  const router = useRouter();
  const pathname = usePathname() || "/";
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
    // 처음 연 화면이 홈이면 누를 곳이 없다 — 기록만 쌓지 말고 그대로 둔다
    else if (pathname !== "/") router.push("/");
  };

  const style = {
    "--float-content-w": contentWidth,
    ...(lift ? { bottom: `${lift + 8}px` } : {}),
  } as React.CSSProperties;

  return (
    <div
      className="page-float-nav flex flex-col gap-0.5 rounded-full border shadow-lg p-1"
      style={style}
      role="group"
      aria-label="페이지 이동"
    >
      <Button isIconOnly variant="ghost" label="맨 위로 가기" tooltip="맨 위로" onClick={() => scrollTo(0)} icon={
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 19V5M5 12l7-7 7 7" />
        </svg>
      } />
      <Button isIconOnly variant="ghost" label="맨 밑으로 가기" tooltip="맨 밑으로" onClick={() => scrollTo(document.documentElement.scrollHeight)} icon={
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 5v14M5 12l7 7 7-7" />
        </svg>
      } />
      <Button isIconOnly variant="ghost" label="뒤로 가기" tooltip="뒤로 가기" onClick={back} icon={
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M19 12H5M12 19l-7-7 7-7" />
        </svg>
      } />
    </div>
  );
}
