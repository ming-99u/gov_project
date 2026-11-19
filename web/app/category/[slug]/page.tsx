/**
 * 분야별 고정 주소 페이지 — /category/birth 등 6개
 * 검색엔진·AI 가 "출산 지원금", "청년 지원사업" 같은 검색어로 찾을 수 있는 목록 페이지.
 */
import { Fragment } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import ProgramCard from "@/components/ProgramCard";
import CategoryIcon from "@/components/CategoryIcon";
import AdGate from "@/components/AdGate";
import { LIST_AD_AFTER } from "@/lib/ad-policy";
import NoAds from "@/components/NoAds";
import AlertCta from "@/components/AlertCta";
import { isThinListing } from "@/lib/ad-policy";
import { hubDescription, hubTitle } from "@/lib/seo";
import { listProgramsByCategory } from "@/lib/db";
import { CATEGORY_PAGES, categoryPageBySlug, SIDO_LIST, SITE_NAME, SITE_URL } from "@/lib/site";
import { normalizeSido } from "@/lib/regions";

// 5분마다 새로 만들고 그 사이에는 만들어 둔 페이지를 보낸다 (DB 조회도 5분 캐시)
export const revalidate = 300;

// 6개 분야는 빌드 때 미리 만든다 (없으면 Next 14 가 매 요청 새로 그리는 페이지로 취급)
export function generateStaticParams() {
  return CATEGORY_PAGES.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const page = categoryPageBySlug(slug);
  if (!page) return { title: "페이지를 찾을 수 없어요" };
  const url = `${SITE_URL}/category/${page.slug}`;
  // 사업이 MIN_LISTING_ITEMS 건 미만인 분야는 얇은 페이지라 검색 색인에서 뺀다 (채워지면 자동으로 다시 색인)
  // 조회 실패 때는 색인을 그대로 둔다. 본문과 같은 조회라 캐시를 같이 쓴다.
  const count = await listProgramsByCategory(page.category, 100).then((r) => r.length).catch(() => null);
  const thin = count !== null && isThinListing(count);
  const title = hubTitle(page.label, count);
  const description = hubDescription({ name: `${page.label} 분야`, count, intro: page.intro });
  return {
    ...(thin ? { robots: { index: false, follow: true } } : {}),
    title,
    description,
    keywords: page.keywords,
    openGraph: {
      title,
      description,
      url,
      siteName: SITE_NAME,
      images: [{ url: `${SITE_URL}/og-default.png`, width: 1200, height: 630 }],
    },
    alternates: { canonical: url },
  };
}

export default async function CategoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = categoryPageBySlug(slug);
  if (!page) notFound();

  const programs = await listProgramsByCategory(page.category, 100);
  const url = `${SITE_URL}/category/${page.slug}`;

  // 이 분야 사업이 있는 지역 (전국 공통은 따로 센다)
  const regionCount: Record<string, number> = {};
  let nationwide = 0;
  for (const p of programs) {
    const sido = p.fields.시도 ? normalizeSido(p.fields.시도) : null;
    if (sido && SIDO_LIST.includes(sido)) regionCount[sido] = (regionCount[sido] ?? 0) + 1;
    else nationwide += 1;
  }

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: `${page.label} 정부지원사업 모음`,
      description: page.intro,
      url,
      mainEntity: {
        "@type": "ItemList",
        numberOfItems: programs.length,
        itemListElement: programs
          .filter((p) => p.fields.슬러그)
          .slice(0, 50)
          .map((p, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: p.fields.사업명,
            url: `${SITE_URL}/post/${encodeURIComponent(p.fields.슬러그!)}`,
          })),
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "홈", item: SITE_URL },
        { "@type": "ListItem", position: 2, name: `${page.label} 지원사업`, item: url },
      ],
    },
  ];

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      {/* 건수가 적은 분야는 광고를 거둔다 (lib/ad-policy.ts) */}
      {isThinListing(programs.length) && <NoAds />}

      <nav aria-label="경로" className="mb-4 text-[14px] text-[var(--text-subtle)] [&_a]:py-3.5">
        <Link href="/" className="hover:text-[var(--text)]">홈</Link>
        <span className="mx-1.5">›</span>
        <span className="text-[var(--text-muted)]">{page.label} 지원사업</span>
      </nav>

      <header className="mb-6">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-[var(--text)]" style={{ letterSpacing: "-0.03em" }}>
          <CategoryIcon name={page.category} className="h-6 w-6" />
          {page.label} 정부지원사업 모음
        </h1>
        <p className="mt-2 max-w-2xl text-[15px] leading-[1.75] text-[var(--text-muted)]">{page.intro}</p>
        <p className="mt-3 text-[14px] text-[var(--text-subtle)]">
          지금 볼 수 있는 {page.label} 지원은 <strong className="text-[var(--text)]">{programs.length}건</strong>이에요
          {nationwide > 0 && <> (전국 공통 {nationwide}건 포함)</>}.
        </p>
      </header>

      {/* 다른 분야 */}
      <nav aria-label="다른 분야" className="mb-6 flex flex-wrap gap-2">
        {CATEGORY_PAGES.map((c) => (
          <Link
            key={c.slug}
            href={`/category/${c.slug}`}
            aria-current={c.slug === page.slug ? "page" : undefined}
            className={`inline-flex min-h-[44px] items-center rounded-full border px-3.5 text-[14px] transition-colors ${
              c.slug === page.slug
                ? "border-[var(--text)] bg-[var(--text)] font-semibold text-white"
                : "border-[var(--border)] bg-white text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]"
            }`}
          >
            {c.label}
          </Link>
        ))}
      </nav>

      {programs.length === 0 ? (
        <div className="py-20 text-center text-[var(--text-subtle)]">
          <p className="text-sm">아직 모아둔 {page.label} 지원이 없어요. 곧 채워 넣을게요.</p>
          <Link href="/" className="mt-2 inline-block text-xs underline">전체 지원 보기</Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {programs.map((rec, i) => (
            <Fragment key={rec.id}>
              <ProgramCard data={rec} />
              {LIST_AD_AFTER.has(i) && i + 1 < programs.length && (
                <div className="col-span-full">
                  <AdGate surface="grid" slot="list-feed" className="ad-banner-wrap" />
                </div>
              )}
            </Fragment>
          ))}
        </div>
      )}

      <div className="mt-10">
        <AlertCta topic={page.label} />
      </div>

      {/* 지역별로 보기 — 이 분야 글이 있는 시도만 (없는 곳은 빈 화면으로 보내게 된다) */}
      {SIDO_LIST.some((s) => regionCount[s]) && <section className="mt-12 border-t border-[var(--border)] pt-8">
        <h2 className="mb-3 text-sm font-semibold text-[var(--text-muted)]">지역별로 보기</h2>
        <div className="flex flex-wrap gap-2">
          {SIDO_LIST.filter((s) => regionCount[s]).map((sido) => (
            <Link
              key={sido}
              href={`/region/${encodeURIComponent(sido)}?cat=${encodeURIComponent(page.category)}`}
              className="rounded-full border border-[var(--border)] bg-white inline-flex min-h-[44px] items-center px-3.5 text-xs text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text)]"
            >
              {sido}
              <span className="ml-1 font-semibold text-[#3569e8]">{regionCount[sido]}</span>
            </Link>
          ))}
        </div>
      </section>}
    </div>
  );
}
