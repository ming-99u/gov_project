"use client";
import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { TopNav, TopNavHeading, TopNavItem } from "@astryxdesign/core/TopNav";
import { Button } from "@astryxdesign/core/Button";
import NavUser from "./NavUser";

/**
 * 주 메뉴 — 데스크톱 탭과 모바일 하단 메뉴가 같은 목록을 쓴다.
 * 상황별 가이드(/guide)·제도 비교(/compare)를 정식 탭으로 올렸다 (상세 페이지 하단·푸터에만 있던 진입점).
 * 모바일은 6칸이라 `short` 를 쓴다 (전체 이름은 aria-label 로 읽힌다).
 */
const links = [
  { href: "/", label: "지원 찾기", short: "지원", icon: "M21 21l-5-5m1-5a6 6 0 11-12 0 6 6 0 0112 0" },
  { href: "/me", label: "맞춤 혜택", short: "맞춤", icon: "M20 5a5 5 0 00-8 1 5 5 0 00-8-1c-4 5 4 11 8 14 4-3 12-9 8-14Z" },
  { href: "/guide", label: "상황별 가이드", short: "가이드", icon: "M9 6h11M9 12h11M9 18h11M4 6l1.4 1.4L8 5M4 12l1.4 1.4L8 11M4 18l1.4 1.4L8 17" },
  { href: "/compare", label: "제도 비교", short: "비교", icon: "M4 8h7M4 8l2.5-2.5M4 8l2.5 2.5M20 16h-7M20 16l-2.5-2.5M20 16l-2.5 2.5" },
  { href: "/calculator", label: "계산기", short: "계산기", icon: "M6 3h12v18H6zM9 7h6M9 11h1m4 0h1m-6 4h1m4 0h1" },
  { href: "/community", label: "회원 후기·질문", short: "후기", icon: "M21 12a8 8 0 01-8 8H8l-5 3 1.4-4.2A8 8 0 1121 12z" },
  { href: "/mypage", label: "찜·알림", short: "찜", icon: "M18 8a6 6 0 00-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" },
];
export default function NavBar() {
  const { data: session, status } = useSession();
  const path = usePathname();
  const active = (href: string) => href === "/" ? path === "/" || path.startsWith("/region") : path === href || path.startsWith(`${href}/`);
  // 로그인·가입 뒤 보던 화면으로 돌아오게 — 홈이면 붙이지 않는다
  const back = path === "/" ? "" : `?callbackUrl=${encodeURIComponent(path)}`;
  return <>
    <a href="#main-content" className="skip-link">본문으로 이동</a>
    <TopNav
      label="주 메뉴"
      heading={<TopNavHeading logo={<span className="brand-mark" aria-hidden="true">복<span/></span>} heading="복지알리미" headingHref="/" />}
      startContent={<div className="hidden md:contents">{links.map(l => <TopNavItem key={l.href} label={l.label} href={l.href} isSelected={active(l.href)} />)}</div>}
      endContent={status === "loading" ? <span className="skeleton-shimmer h-8 w-20"/> : session ? <NavUser name={session.user?.name} isAdmin={(session.user as { isAdmin?: boolean } | undefined)?.isAdmin}/> : path.startsWith("/auth") ? null : <><Button label="로그인" variant="ghost" href={`/auth/login${back}`} /><Button label="시작하기" variant="primary" href={`/auth/signup${back}`} /></>}
    />
    {/* 모바일 하단 메뉴 — Astryx 에 대응하는 부품이 없어 그대로 둔다 */}
    <nav className="mobile-nav" aria-label="모바일 메뉴">{links.map(l => <Link key={l.href} href={l.href} aria-label={l.label} aria-current={active(l.href) ? "page" : undefined}><svg width="23" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={l.icon}/></svg>{l.short}</Link>)}</nav>
  </>;
}
