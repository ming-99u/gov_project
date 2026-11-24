import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import AdGate from "@/components/AdGate";
import { COMPARES, loadCompare, loadCompareSlugs } from "@/lib/compares";
import { compareCategoryTags, compareMatchKeywords, listCuratedPrograms } from "@/lib/curated-programs";
import CuratedProgramList from "@/components/CuratedProgramList";
import { SITE_NAME, SITE_URL } from "@/lib/site";

// 본문은 Supabase curated_pages 에서 읽는다 — 5분마다 다시 그려 DB 수정이 배포 없이 반영된다.
export const revalidate = 300;
export const dynamicParams = true;

export async function generateStaticParams() {
  const slugs = await loadCompareSlugs().catch(() => COMPARES.map((c) => c.slug));
  return slugs.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const c = await loadCompare(slug);
  if (!c) return {};
  const url = `${SITE_URL}/compare/${c.slug}`;
  return {
    title: c.title,
    description: c.description,
    keywords: c.keywords,
    alternates: { canonical: url },
    openGraph: {
      title: c.title,
      description: c.description,
      type: "article",
      url,
      siteName: SITE_NAME,
      locale: "ko_KR",
    },
  };
}

export default async function CompareDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = await loadCompare(slug);
  if (!c) notFound();

  // 두 제도에 실제로 걸리는 지원사업 — programs 를 그때그때 읽는다 (마감·모집 상태가 수집 결과를 따라감)
  // 낱말(전세·버팀목·보증금…)을 먼저 걸어 분야만으로는 안 잡히는 사업까지 붙인다
  const related = await listCuratedPrograms({
    slugs: c.programSlugs ?? [],
    keywords: compareMatchKeywords(c.slug),
    categories: c.categoryTags?.length ? c.categoryTags : compareCategoryTags(c),
    limit: 5,
  });

  const url = `${SITE_URL}/compare/${c.slug}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        headline: c.title,
        description: c.description,
        url,
        inLanguage: "ko-KR",
        dateModified: c.updatedAt,
        publisher: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
      },
      {
        "@type": "FAQPage",
        mainEntity: c.faqs.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "홈", item: SITE_URL },
          { "@type": "ListItem", position: 2, name: "제도 비교", item: `${SITE_URL}/compare` },
          { "@type": "ListItem", position: 3, name: c.title, item: url },
        ],
      },
    ],
  };

  const card = "rounded-[var(--r-lg)] border border-[var(--border)] bg-white p-5 shadow-xs";
  const h2 = "mb-3 text-base font-bold text-[var(--text)]";

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="mx-auto max-w-3xl px-4 py-10">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

        <nav aria-label="위치" className="mb-4 text-[13px] text-[var(--text-subtle)]">
          <Link href="/" className="hover:text-[var(--text)]">홈</Link>
          <span className="mx-1.5">/</span>
          <Link href="/compare" className="hover:text-[var(--text)]">제도 비교</Link>
          <span className="mx-1.5">/</span>
          <span className="text-[var(--text-muted)]">{c.title}</span>
        </nav>

        <header className="mb-5">
          <span className="mb-2 inline-flex items-center gap-1.5 text-[13px] font-bold" style={{ color: c.color }}>
            <span className="h-[3px] w-5 rounded-full" style={{ background: c.color }} aria-hidden="true" />
            {c.short}
          </span>
          <h1 className="text-[1.5rem] font-extrabold leading-snug text-[var(--text)]">{c.title}</h1>
          <p className="mt-2 text-[15px] leading-[1.8] text-[var(--text-muted)]">{c.intro}</p>
        </header>

        {/* 결론 먼저 */}
        <section className="mb-4 rounded-[var(--r-lg)] border p-5" style={{ borderColor: `${c.color}40`, background: `${c.color}0d` }}>
          <h2 className="mb-2 text-sm font-bold" style={{ color: c.color }}>한 줄 결론</h2>
          <p className="text-[15px] font-medium leading-[1.8] text-[var(--text)]">{c.verdict}</p>
        </section>

        {/* 두 제도 요약 */}
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[c.a, c.b].map((x, i) => (
            <div key={x.name} className={card}>
              <p className="mb-1 text-[13px] font-semibold text-[var(--text-subtle)]">{i === 0 ? "A" : "B"}</p>
              <h2 className="mb-1.5 text-[16px] font-bold text-[var(--text)]">{x.name}</h2>
              <p className="text-[14.5px] leading-[1.75] text-[var(--text-muted)]">{x.summary}</p>
            </div>
          ))}
        </div>

        {/* 비교표 — 휴대폰은 항목별 카드(560px 표는 390px에서 B열이 통째로 화면 밖이었다), sm 이상은 표 */}
        <section className={card}>
          <h2 className={h2}>조건·금액 비교</h2>
          <dl className="sm:hidden">
            {c.table.rows.map(([item, av, bv]) => (
              <div key={item} className="border-t border-[var(--border)] py-3 first:border-t-0 first:pt-0">
                <dt className="text-[13px] font-semibold text-[var(--text-muted)]">{item}</dt>
                <dd className="mt-1 flex gap-2 text-[14px] leading-[1.65] text-[var(--text)]">
                  <span className="mt-[3px] h-4 shrink-0 rounded-[4px] bg-[var(--surface-muted)] px-1.5 text-[11px] font-bold leading-4 text-[var(--text-muted)]">
                    A
                  </span>
                  <span className="min-w-0">{av}</span>
                </dd>
                <dd className="mt-1 flex gap-2 text-[14px] leading-[1.65] text-[var(--text)]">
                  <span className="mt-[3px] h-4 shrink-0 rounded-[4px] bg-[var(--surface-muted)] px-1.5 text-[11px] font-bold leading-4 text-[var(--text-muted)]">
                    B
                  </span>
                  <span className="min-w-0">{bv}</span>
                </dd>
              </div>
            ))}
          </dl>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[560px] text-[14px]">
              <thead>
                <tr className="text-left text-[var(--text-muted)]">
                  <th className="w-[22%] py-2 pr-3 font-semibold">항목</th>
                  <th className="py-2 pr-3 font-semibold text-[var(--text)]">{c.a.name}</th>
                  <th className="py-2 font-semibold text-[var(--text)]">{c.b.name}</th>
                </tr>
              </thead>
              <tbody>
                {c.table.rows.map(([item, av, bv]) => (
                  <tr key={item} className="border-t border-[var(--border)] align-top">
                    <td className="py-2 pr-3 font-semibold text-[var(--text-muted)]">{item}</td>
                    <td className="py-2 pr-3 text-[var(--text)]">{av}</td>
                    <td className="py-2 text-[var(--text)]">{bv}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 중복 수혜 */}
        <section className={`${card} mt-4`}>
          <h2 className={h2}>{c.overlap.title}</h2>
          <ul className="space-y-2.5">
            {c.overlap.points.map((p) => (
              <li key={p} className="flex gap-2.5 text-[15px] leading-[1.75] text-[var(--text-muted)]">
                <span className="mt-[9px] h-1 w-1 shrink-0 rounded-full" style={{ background: c.color }} aria-hidden="true" />
                <span>{p}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* 본문 중간 광고 — 비교표와 중복 수혜를 읽은 지점. 위 첫 화면·아래 링크 버튼과 떨어져 있다 */}
        <AdGate surface="in-article" slot="post-mid" className="ad-banner-wrap my-6" />

        {/* 상황별 선택 */}
        <section className={card}>
          <h2 className={h2}>내 상황에서는</h2>
          <ul className="divide-y divide-[var(--border)]">
            {c.choose.map((ch) => (
              <li key={ch.when} className="py-3">
                <p className="text-[14.5px] font-semibold text-[var(--text)]">{ch.when}</p>
                <p className="mt-0.5 text-[14.5px] leading-[1.75]" style={{ color: c.color }}>{ch.pick}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* 계산기 */}
        <section className={`${card} mt-4`}>
          <h2 className={h2}>내 조건으로 계산해 보기</h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {c.calculators.map((x) => (
              <Link
                key={x.href}
                href={x.href}
                className="flex min-h-[48px] items-center justify-between rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--bg)] px-4 text-[14.5px] text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text)]"
              >
                {x.label}
                <span aria-hidden="true">→</span>
              </Link>
            ))}
          </div>
          {c.guides.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {c.guides.map((x) => (
                <Link
                  key={x.href}
                  href={x.href}
                  className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--border)] bg-white px-3.5 text-[14px] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]"
                >
                  {x.label} →
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* 지금 신청할 수 있는 연결 사업 — programs 를 그때그때 읽는다 */}
        {related.length > 0 && (
          <section className={`${card} mt-4`}>
            <h2 className={h2}>두 제도에 걸리는 지원사업</h2>
            <p className="mb-1 text-[13px] text-[var(--text-subtle)]">
              매일 수집한 지원사업 중 관련된 것만 골랐어요. 마감일은 수집 결과를 따릅니다.
            </p>
            <CuratedProgramList items={related} />
          </section>
        )}

        {/* FAQ */}
        <section className={`${card} mt-4`}>
          <h2 className={h2}>자주 묻는 질문</h2>
          <div className="divide-y divide-[var(--border)]">
            {c.faqs.map((f) => (
              <details key={f.q} className="group">
                <summary className="flex min-h-[44px] cursor-pointer list-none items-center py-2.5 font-semibold text-[var(--text)] marker:hidden">
                  <span className="mr-1.5 text-[var(--accent)]">Q.</span>
                  {f.q}
                </summary>
                <p className="pb-3 text-[14.5px] leading-[1.8] text-[var(--text-muted)]">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <p className="mt-6 text-[14px] leading-[1.8] text-[var(--text-muted)]">
          조건과 금액은 해마다 바뀌어요. 신청 전에 공식 사이트에서 확인해 주세요:{" "}
          <a href={c.official.href} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--accent-dark)] underline underline-offset-2">
            {c.official.label}
          </a>
          <span className="mt-1 block text-[13px] text-[var(--text-subtle)]">내용 확인일 {c.updatedAt} · 이 비교는 참고용이고, 실제 자격과 금액은 기관 심사로 정해져요.</span>
        </p>

        <div className="mt-6 flex flex-wrap gap-2">
          <Link href="/compare" className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--border)] bg-white px-3.5 text-[14px] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]">
            다른 비교 보기 →
          </Link>
          <Link href="/me" className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--border)] bg-white px-3.5 text-[14px] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]">
            내 조건으로 맞춤 지원 보기 →
          </Link>
        </div>
      </div>
    </div>
  );
}
