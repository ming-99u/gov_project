/**
 * 복지 용어 사전 — 상세 페이지의 '어려운 말 풀이'가 이곳으로 연결된다.
 * 용어 정의는 lib/glossary.ts 한 곳에서 관리하고, 근거 법령을 함께 보여 준다.
 */
import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import AdGate from "@/components/AdGate";
import { GLOSSARY } from "@/lib/glossary";
import { SITE_NAME, SITE_URL } from "@/lib/site";

const TITLE = "복지 용어 사전 — 기준 중위소득·소득인정액·차상위계층 뜻";
const DESCRIPTION =
  "정부 지원사업 공고에 자주 나오는 기준 중위소득, 소득인정액, 차상위계층, 통상임금 같은 말을 쉬운 말로 풀었어요. 용어마다 근거 법령을 함께 적었어요.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/glossary` },
  openGraph: { title: TITLE, description: DESCRIPTION, url: `${SITE_URL}/glossary`, siteName: SITE_NAME },
};

export default function GlossaryPage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "DefinedTermSet",
    name: "복지 용어 사전",
    url: `${SITE_URL}/glossary`,
    hasDefinedTerm: GLOSSARY.map((g) => ({
      "@type": "DefinedTerm",
      name: g.term,
      description: g.body,
      url: `${SITE_URL}/glossary#${g.slug}`,
    })),
  };

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <nav aria-label="경로" className="mb-4 text-[13px] text-[var(--text-subtle)]">
        <Link href="/" className="hover:text-[var(--text)]">홈</Link>
        <span className="mx-1.5">›</span>
        <span className="text-[var(--text-muted)]">복지 용어 사전</span>
      </nav>

      <header className="mb-8">
        <h1 className="text-2xl font-bold text-[var(--text)]" style={{ letterSpacing: "-0.03em" }}>복지 용어 사전</h1>
        <p className="mt-3 text-[14.5px] leading-[1.75] text-[var(--text-muted)]">{DESCRIPTION}</p>
      </header>

      <nav aria-label="용어 목록" className="mb-8 flex flex-wrap gap-2">
        {GLOSSARY.map((g) => (
          <a key={g.slug} href={`#${g.slug}`} className="rounded-full border border-[var(--border)] bg-white px-3 py-1.5 text-[13px] text-[var(--text-muted)] hover:text-[var(--text)]">
            {g.term}
          </a>
        ))}
      </nav>

      <div className="space-y-4 break-keep">
        {GLOSSARY.map((g, i) => (
          <Fragment key={g.slug}>
          <section id={g.slug} className="scroll-mt-24 rounded-2xl border border-[var(--border)] bg-white p-6 shadow-sm">
            <h2 className="text-lg font-bold text-[var(--text)]">{g.term}</h2>
            <p className="mt-1 text-[14.5px] font-medium leading-relaxed text-[var(--text)]">{g.short}</p>
            <p className="mt-2 text-sm leading-[1.8] text-[var(--text-muted)]">{g.body}</p>
            <p className="mt-3 text-xs text-[var(--text-subtle)]">
              근거:{" "}
              <a href={g.source.url} target="_blank" rel="noopener noreferrer" className="underline">{g.source.label}</a>
            </p>
          </section>
          {i === 4 && <AdGate surface="in-article" slot="glossary-mid" className="ad-banner-wrap" />}
          </Fragment>
        ))}
      </div>
    </main>
  );
}
