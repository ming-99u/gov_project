"use client";

import Link from "next/link";
import type { AnchorHTMLAttributes, ReactNode } from "react";

/**
 * 프리페치를 끈 next/link — 로그인·가입(`/auth/*`) 링크 전용.
 *
 * 2026-12-17 PR #173 라이브 검증: 로그인·가입 링크의 RSC 프리페치(`?_rsc=`)가 Cloudflare 챌린지(403)에
 * 걸려 콘솔에 에러가 남았다. 실제 클릭 이동에는 문제가 없었지만(챌린지는 프리페치에만), 콘솔 잡음과
 * 불필요한 요청을 남긴다. `/auth/*` 는 세션을 읽는 동적 화면이라 정적 프리페치로 얻을 것도 없어,
 * 그 링크만 프리페치를 끈다.
 *
 * Astryx Button·Link 는 `prefetch` prop 을 받지 않지만 `as` 로 링크 컴포넌트를 갈아 끼울 수 있다
 * (components/AstryxProviders.tsx 의 LinkProvider 기본값과 같은 next/link 를 쓰되 prefetch 만 끈다).
 */
export default function NoPrefetchLink({
  href,
  children,
  ...rest
}: { href: string; children?: ReactNode } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <Link href={href} prefetch={false} {...rest}>
      {children}
    </Link>
  );
}
