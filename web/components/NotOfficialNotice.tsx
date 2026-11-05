"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { showsNotOfficialNotice } from "@/lib/ad-policy";

/**
 * 광고가 나오는 화면 맨 위의 한 줄 고지.
 * 서브도메인(gov.)과 이름 때문에 공공기관 사이트로 오인하지 않도록, 광고보다 먼저 보이게 둔다.
 */
export default function NotOfficialNotice() {
  const pathname = usePathname() || "/";
  if (!showsNotOfficialNotice(pathname)) return null;
  return (
    <div className="not-official-notice" role="note">
      <p>
        <span aria-hidden="true">ⓘ</span> 복지알리미는 <strong>공식 정부 사이트가 아닌</strong> 민간 정보 서비스예요. 신청은 각 기관 공식 사이트에서 해요.{" "}
        <Link href="/about">자세히</Link>
      </p>
    </div>
  );
}
