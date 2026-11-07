import type { Metadata } from "next";

// /me 는 클라이언트 컴포넌트라 metadata 를 여기서 준다. 개인 조건 화면 — 색인 제외 (robots.ts 와 같은 뜻)
export const metadata: Metadata = { title: "맞춤 혜택 찾기", robots: { index: false, follow: false } };

export default function MeLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
