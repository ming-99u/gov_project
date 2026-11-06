/**
 * 상세 페이지 용어 풀이 — 본문에 나온 공용 사전 용어만 (lib/glossary.ts).
 */
import Link from "next/link";
import type { GlossaryTerm } from "@/lib/glossary";

export default function GlossaryBox({ terms, color }: { terms: GlossaryTerm[]; color: string }) {
  if (!terms.length) return null;
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-white p-6 shadow-sm" aria-labelledby="glossary-box">
      <h2 id="glossary-box" className="mb-3 flex items-center gap-2 text-base font-semibold text-[var(--text)]">
        <span className="inline-block h-4 w-0.5 rounded-full" style={{ backgroundColor: color }} />
        어려운 말 풀이
      </h2>
      <dl className="space-y-3">
        {terms.map((t) => (
          <div key={t.slug}>
            <dt className="text-sm font-semibold text-[var(--text)]">
              <Link href={`/glossary#${t.slug}`} className="hover:underline">{t.term}</Link>
            </dt>
            <dd className="mt-0.5 text-sm leading-relaxed text-[var(--text-muted)]">{t.short}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-[var(--text-subtle)]">
        <Link href="/glossary" className="underline">복지 용어 사전 전체 보기 →</Link>
      </p>
    </section>
  );
}
