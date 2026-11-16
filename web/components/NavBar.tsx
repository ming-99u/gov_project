"use client";
import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import NavUser from "./NavUser";
const links = [{href:"/",label:"지원 찾기",icon:"M21 21l-5-5m1-5a6 6 0 11-12 0 6 6 0 0112 0"},{href:"/me",label:"맞춤 혜택",icon:"M20 5a5 5 0 00-8 1 5 5 0 00-8-1c-4 5 4 11 8 14 4-3 12-9 8-14Z"},{href:"/calculator",label:"계산기",icon:"M6 3h12v18H6zM9 7h6M9 11h1m4 0h1m-6 4h1m4 0h1"},{href:"/mypage",label:"찜·알림",icon:"M18 8a6 6 0 00-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"}];
export default function NavBar() {
  const { data: session, status } = useSession();
  const path = usePathname();
  const active = (href: string) => href === "/" ? path === "/" || path.startsWith("/region") : path === href || path.startsWith(`${href}/`);
  // 로그인·가입 뒤 보던 화면으로 돌아오게 — 홈이면 붙이지 않는다
  const back = path === "/" ? "" : `?callbackUrl=${encodeURIComponent(path)}`;
  return <><a href="#main-content" className="skip-link">본문으로 이동</a><header className="site-header"><nav className="site-nav" aria-label="주 메뉴"><Link href="/" className="brand"><span className="brand-mark">복<span/></span>복지알리미<span className="brand-dot">.</span></Link><div className="desktop-nav">{links.map(l => <Link key={l.href} href={l.href} aria-current={active(l.href) ? "page" : undefined}>{l.label}</Link>)}</div><div className="nav-account">{status === "loading" ? <span className="skeleton-shimmer h-8 w-20"/> : session ? <NavUser name={session.user?.name} isAdmin={(session.user as { isAdmin?: boolean } | undefined)?.isAdmin}/> : path.startsWith("/auth") ? null : <><Link href={`/auth/login${back}`} className="nav-login">로그인</Link><Link href={`/auth/signup${back}`} className="nav-signup">시작하기 <span>↗</span></Link></>}</div></nav></header><nav className="mobile-nav" aria-label="모바일 메뉴">{links.map(l => <Link key={l.href} href={l.href} aria-current={active(l.href) ? "page" : undefined}><svg width="23" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={l.icon}/></svg>{l.label}</Link>)}</nav></>;
}
