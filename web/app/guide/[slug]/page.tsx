import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import AdGate from "@/components/AdGate";
import CuratedProgramList from "@/components/CuratedProgramList";
import { GUIDES, loadGuide, loadGuideSlugs } from "@/lib/guides";
import { guideCategoryTags, guideMatchKeywords, listCuratedPrograms } from "@/lib/curated-programs";
import { SITE_NAME, SITE_URL } from "@/lib/site";

// 본문은 Supabase curated_pages 에서 읽는다 — 5분마다 다시 그려 DB 수정이 배포 없이 반영된다.
// DB 가 없으면(빌드·마이그레이션 전) 정적 GUIDES 로 그대로 뜬다.
export const revalidate = 300;
export const dynamicParams = true;

export async function generateStaticParams() {
  // 빌드 때 DB 를 못 읽어도 정적 slug 로 전부 만들어 둔다 (dynamicParams=true 라 새 slug 는 요청 때 그린다)
  const slugs = await loadGuideSlugs().catch(() => GUIDES.map((g) => g.slug));
  return slugs.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const g = await loadGuide(slug);
  if (!g) return {};
  const url = `${SITE_URL}/guide/${g.slug}`;
  return {
    title: g.title,
    description: g.description,
    keywords: g.keywords,
    alternates: { canonical: url },
    openGraph: {
      title: g.title,
      description: g.description,
      type: "article",
      url,
      siteName: SITE_NAME,
      locale: "ko_KR",
    },
  };
}

export default async function GuideDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const g = await loadGuide(slug);
  if (!g) notFound();

  // 연결 지원사업 — 직접 지정(slug) → 이 상황의 낱말(전세·육아휴직…) → 분야(/category/<slug>) 순.
  // programs 를 그때그때 읽으므로 마감·모집 상태가 수집 결과를 따라간다.
  const related = await listCuratedPrograms({
    slugs: g.programSlugs ?? [],
    keywords: guideMatchKeywords(g.slug),
    categories: g.categoryTags?.length ? g.categoryTags : guideCategoryTags(g),
    limit: 6,
  });

  const url = `${SITE_URL}/guide/${g.slug}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        headline: g.title,
        description: g.description,
        url,
        inLanguage: "ko-KR",
        dateModified: g.updatedAt,
        publisher: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
      },
      {
        "@type": "FAQPage",
        mainEntity: g.faqs.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "홈", item: SITE_URL },
          { "@type": "ListItem", position: 2, name: "상황별 가이드", item: `${SITE_URL}/guide` },
          { "@type": "ListItem", position: 3, name: g.title, item: url },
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
          <Link href="/guide" className="hover:text-[var(--text)]">상황별 가이드</Link>
          <span className="mx-1.5">/</span>
          <span className="text-[var(--text-muted)]">{g.title}</span>
        </nav>

        <header className="mb-6">
          <span className="mb-2 inline-flex items-center gap-1.5 text-[13px] font-bold" style={{ color: g.color }}>
            <span className="h-[3px] w-5 rounded-full" style={{ background: g.color }} aria-hidden="true" />
            {g.steps.length}단계 체크리스트
          </span>
          <h1 className="text-[1.5rem] font-extrabold leading-snug text-[var(--text)]">{g.title}</h1>
          <p className="mt-2 text-[15px] leading-[1.8] text-[var(--text-muted)]">{g.intro}</p>
          <ul className="mt-3 flex flex-wrap gap-1.5">
            {g.who.map((w) => (
              <li key={w} className="rounded-full border border-[var(--border)] bg-white px-3 py-1 text-[13px] text-[var(--text-muted)]">
                {w}
              </li>
            ))}
          </ul>
        </header>

        {/* 준비서류 — 먼저 훑고 시작할 수 있게 */}
        <section className="mb-4 rounded-[var(--r-lg)] border border-[var(--accent-border)] bg-[var(--accent-soft)] p-5">
          <h2 className="mb-2 text-sm font-bold text-[var(--accent-dark)]">미리 챙겨 두면 좋은 서류</h2>
          <ul className="space-y-1 text-[14px] text-[var(--text)]">
            {g.documents.map((d) => (
              <li key={d} className="flex gap-2">
                <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-[var(--accent)]" aria-hidden="true" />
                {d}
              </li>
            ))}
          </ul>
        </section>

        {/* 단계 */}
        <div className="space-y-4">
          {g.steps.map((s, i) => (
            <section key={s.phase} className={card}>
              <div className="mb-3 flex items-start gap-3">
                <span
                  className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold text-white"
                  style={{ background: g.color }}
                  aria-hidden="true"
                >
                  {i + 1}
                </span>
                <h2 className="text-[16px] font-bold leading-snug text-[var(--text)]">{s.phase}</h2>
              </div>
              <ul className="space-y-2.5">
                {s.items.map((it) => (
                  <li key={it} className="flex gap-2.5 text-[15px] leading-[1.75] text-[var(--text-muted)]">
                    <svg className="mt-1 h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="none" stroke={g.color} strokeWidth={2} aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4 10.5l4 4 8-9" />
                    </svg>
                    <span>{it}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        {/* 본문 중간 광고 — 단계를 다 읽은 뒤. 위쪽 첫 화면과 외부 링크 버튼에서는 떨어져 있다 */}
        <AdGate surface="in-article" slot="post-mid" className="ad-banner-wrap my-6" />

        {/* 관련 계산기 */}
        <section className={card}>
          <h2 className={h2}>이 상황에서 바로 계산해 보세요</h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {g.calculators.map((c) => (
              <Link
                key={c.href}
                href={c.href}
                className="flex min-h-[48px] items-center justify-between rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--bg)] px-4 text-[14.5px] text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text)]"
              >
                {c.label}
                <span aria-hidden="true">→</span>
              </Link>
            ))}
          </div>
          {g.compares.length > 0 && (
            <>
              <h3 className="mb-2 mt-4 text-sm font-semibold text-[var(--text)]">헷갈리는 제도는 비교로</h3>
              <div className="flex flex-wrap gap-2">
                {g.compares.map((c) => (
                  <Link
                    key={c.href}
                    href={c.href}
                    className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--border)] bg-white px-3.5 text-[14px] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]"
                  >
                    {c.label} →
                  </Link>
                ))}
              </div>
            </>
          )}
        </section>

        {/* 지금 신청할 수 있는 연결 사업 — programs 를 그때그때 읽는다 (마감·모집 상태가 수집 결과를 따라감) */}
        {related.length > 0 && (
          <section className={`${card} mt-4`}>
            <h2 className={h2}>지금 신청할 수 있는 지원사업</h2>
            <p className="mb-1 text-[13px] text-[var(--text-subtle)]">
              매일 수집한 지원사업 중 이 상황에 맞는 것만 골랐어요. 마감일은 수집 결과를 따릅니다.
            </p>
            <CuratedProgramList items={related} />
          </section>
        )}

        {/* 관련 지원사업 */}
        <section className={`${card} mt-4`}>
          <h2 className={h2}>관련 지원사업 모아 보기</h2>
          <ul className="divide-y divide-[var(--border)]">
            {g.programs.map((p) => (
              <li key={p.href}>
                <Link href={p.href} className="flex items-center justify-between gap-3 py-3 text-[14.5px] text-[var(--text)] hover:text-[var(--accent-dark)]">
                  <span>
                    <span className="font-semibold">{p.label}</span>
                    <span className="ml-2 text-[13px] text-[var(--text-subtle)]">{p.note}</span>
                  </span>
                  <span aria-hidden="true" className="text-[var(--text-subtle)]">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* FAQ */}
        <section className={`${card} mt-4`}>
          <h2 className={h2}>자주 묻는 질문</h2>
          <div className="divide-y divide-[var(--border)]">
            {g.faqs.map((f) => (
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
          조건과 금액은 해마다 바뀌어요. 신청 전에 아래 공식 사이트에서 확인해 주세요:{" "}
          <a href={g.official.href} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--accent-dark)] underline underline-offset-2">
            {g.official.label}
          </a>
          <span className="mt-1 block text-[13px] text-[var(--text-subtle)]">내용 확인일 {g.updatedAt} · 이 가이드는 참고용이고, 실제 지원 여부는 기관 심사로 정해져요.</span>
        </p>

        <div className="mt-6 flex flex-wrap gap-2">
          <Link href="/guide" className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--border)] bg-white px-3.5 text-[14px] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]">
            다른 상황 가이드 →
          </Link>
          <Link href="/compare" className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--border)] bg-white px-3.5 text-[14px] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]">
            제도 비교 →
          </Link>
          <Link href="/me" className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--border)] bg-white px-3.5 text-[14px] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]">
            내 조건으로 맞춤 지원 보기 →
          </Link>
        </div>
      </div>
    </div>
  );
}
