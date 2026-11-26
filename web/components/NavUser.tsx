"use client";

import { signOut } from "next-auth/react";
import { Button } from "@astryxdesign/core/Button";

interface NavUserProps {
  name?: string | null;
  isAdmin?: boolean;
}

export default function NavUser({ name, isAdmin }: NavUserProps) {
  return (
    <>
      {isAdmin && <Button label="운영자" size="sm" href="/admin" />}
      <Button label={name || "내 정보"} variant="ghost" size="sm" href="/mypage" />
      <Button label="로그아웃" variant="ghost" size="sm" onClick={() => signOut({ callbackUrl: "/" })} />
    </>
  );
}
