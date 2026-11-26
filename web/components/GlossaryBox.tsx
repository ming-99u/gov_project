/**
 * 상세 페이지 용어 풀이 — 본문에 나온 공용 사전 용어만 (lib/glossary.ts).
 *
 * 글을 읽는 그 자리에서 보이게 두 군데에 둔다 (2026-11-10: 글 아래에 있으면 내려가야만 보였다)
 *  - side: 넓은 화면 오른쪽, 신청 카드 아래 (스크롤해도 따라온다)
 *  - fold: 휴대폰, '한눈에 보기' 바로 아래에 한 줄로 접어 둔다 (누르면 펼쳐진다)
 */
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import Link from "next/link";
import type { GlossaryTerm } from "@/lib/glossary";

function Terms({ terms }: { terms: GlossaryTerm[] }) {
  return (
    <dl className="space-y-2.5">
      {terms.map((t) => (
        <div key={t.slug}>
          <dt className="text-[14px] font-semibold text-[var(--text)]">
            <Link href={`/glossary#${t.slug}`} className="hover:underline">{t.term}</Link>
          </dt>
          <dd className="mt-0.5 text-[14px] leading-relaxed text-[var(--text-muted)]">{t.short}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function GlossaryBox({ terms, variant }: { terms: GlossaryTerm[]; variant: "side" | "fold" }) {
  if (!terms.length) return null;
  if (variant === "fold") {
    return (
      <Card elevation="low" padding={0}><details className="px-4">
        <summary className="cursor-pointer py-3 text-[14px] text-[var(--text-muted)]">
          <span className="font-semibold text-[var(--text)]">어려운 말 풀이</span> · {terms.map((t) => t.term).join(", ")}
        </summary>
        <div className="pb-4"><Terms terms={terms} /></div>
      </details></Card>
    );
  }
  return (
    <section aria-label="어려운 말 풀이"><Card elevation="low" padding={4}>
      <Heading level={2} className="mb-2.5">어려운 말 풀이</Heading>
      <Terms terms={terms} />
      <p className="mt-2.5 text-xs text-[var(--text-subtle)]">
        <Link href="/glossary" className="underline">용어 사전 전체 보기 →</Link>
      </p>
    </Card></section>
  );
}
