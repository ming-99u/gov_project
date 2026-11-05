/**
 * 소개·문의·약관·개인정보처리방침이 함께 쓰는 틀.
 * 제목, 마지막 수정일, 다른 신뢰 페이지로 가는 링크를 같은 모양으로 보여준다.
 */
import Link from "next/link";
import { TRUST_PAGES } from "@/lib/site";

export default function LegalPage({
  path,
  title,
  lead,
  updated,
  children,
}: {
  /** 현재 페이지 경로 — 하단 링크에서 자기 자신을 표시 */
  path: string;
  title: string;
  lead?: string;
  /** 마지막 수정일 (YYYY-MM-DD) */
  updated?: string;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <nav aria-label="경로" className="mb-4 text-[13px] text-[var(--text-subtle)]">
        <Link href="/" className="hover:text-[var(--text)]">홈</Link>
        <span className="mx-1.5">›</span>
        <span className="text-[var(--text-muted)]">{title}</span>
      </nav>

      <header className="mb-8">
        <h1 className="text-2xl font-bold text-[var(--text)]" style={{ letterSpacing: "-0.03em" }}>
          {title}
        </h1>
        {lead && <p className="mt-3 text-[14.5px] leading-[1.75] text-[var(--text-muted)]">{lead}</p>}
        {updated && <p className="mt-2 text-[12.5px] text-[var(--text-subtle)]">마지막 수정일 {updated}</p>}
      </header>

      <article className="prose max-w-none break-keep prose-th:px-2 prose-td:px-2 prose-td:align-top [&_td:first-child]:min-w-[5.5rem] prose-h2:mt-10 prose-h2:mb-3 prose-h2:text-lg prose-h3:text-base prose-p:leading-[1.8] prose-li:my-1 prose-table:text-sm prose-a:text-[var(--accent-dark)]">
        {children}
      </article>

      <nav aria-label="사이트 정보" className="mt-14 flex flex-wrap gap-2 border-t border-[var(--border)] pt-6">
        {TRUST_PAGES.map((p) => (
          <Link
            key={p.href}
            href={p.href}
            aria-current={p.href === path ? "page" : undefined}
            className={`rounded-full border px-3 py-1.5 text-[13px] transition-colors ${
              p.href === path
                ? "border-[var(--text)] bg-[var(--text)] font-semibold text-white"
                : "border-[var(--border)] bg-white text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]"
            }`}
          >
            {p.label}
          </Link>
        ))}
      </nav>
    </main>
  );
}

/** 운영자 이메일 — 없으면 "준비 중" */
export function ContactEmail({ email }: { email: string }) {
  if (!email) return <span className="text-[var(--text-subtle)]">(문의 이메일 준비 중)</span>;
  return <a href={`mailto:${email}`}>{email}</a>;
}
