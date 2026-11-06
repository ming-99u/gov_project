"use client";

/** 클릭을 GA4 이벤트로 남기는 링크 — 공식 신청·알림 안내처럼 세션이 끝나는 지점에 쓴다 */
import Link from "next/link";
import { track } from "@/lib/track";

type Props = React.ComponentProps<"a"> & { event: string; params?: Record<string, string | number | boolean | undefined>; href: string; internal?: boolean };

export default function TrackedLink({ event, params, internal, href, onClick, children, ...rest }: Props) {
  const handle = (e: React.MouseEvent<HTMLAnchorElement>) => {
    track(event, params);
    onClick?.(e);
  };
  if (internal) {
    const { className } = rest;
    return <Link href={href} className={className} onClick={handle}>{children}</Link>;
  }
  return <a href={href} onClick={handle} {...rest}>{children}</a>;
}
