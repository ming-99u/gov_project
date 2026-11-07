import Link from "next/link";
import NoAds from "@/components/NoAds";

export const metadata = { title: "페이지를 찾을 수 없어요", robots: { index: false, follow: false } };

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[var(--surface-subtle)] flex items-center justify-center p-4">
      <NoAds />
      <div className="text-center">
        <div className="text-6xl mb-6">🔍</div>
        <h1 className="text-2xl font-bold text-[var(--text)] mb-2">
          페이지를 찾을 수 없습니다
        </h1>
        <p className="text-[var(--text-muted)] mb-8">
          요청하신 페이지가 존재하지 않거나 이동되었습니다
        </p>
        <Link
          href="/"
          className="inline-block px-6 py-3 bg-[var(--accent)] text-white rounded-xl font-medium hover:bg-[var(--accent)] transition-colors"
        >
          홈으로 돌아가기
        </Link>
      </div>
    </div>
  );
}
