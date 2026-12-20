/**
 * 분야별 고정 주소 페이지 — /category/birth 등 6개
 * 검색엔진·AI 가 "출산 지원금", "청년 지원사업" 같은 검색어로 찾을 수 있는 목록 페이지.
 */
import { Breadcrumbs, BreadcrumbItem } from "@astryxdesign/core/Breadcrumbs";
import { Fragment } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import ProgramCard from "@/components/ProgramCard";
import CategoryMore from "@/components/CategoryMore";
import CategoryIcon from "@/components/CategoryIcon";
import AdGate from "@/components/AdGate";
import { showsListAdAfter } from "@/lib/ad-policy";
import NoAds from "@/components/NoAds";
import AlertCta from "@/components/AlertCta";
import { MoaCrossLink } from "@/components/MoaSeries";
import { isThinListing } from "@/lib/ad-policy";
import { hubDescription, hubTitle } from "@/lib/seo";
import { countVisibleProgramsByCategory, listPrograms, listProgramsByCategory, type ProgramRecord } from "@/lib/db";
import { CATEGORY_PAGES, categoryPageBySlug, SIDO_LIST, SITE_NAME, SITE_URL } from "@/lib/site";
import { normalizeSido } from "@/lib/regions";

// 2026-12-03: 시간 갱신(ISR)을 끄고 배포 때 만든 HTML 을 그대로 쓴다.
// 5분·30분 갱신이던 때 이 화면이 간헐 500 이었다 — 캐시가 지난 뒤의 재생성이 Workers 무료 CPU
// 10ms 를 넘겨 죽으면 Next 의 요청 간 중복제거 프로미스가 끝나지 않은 채 남고, 다음 요청이
// 그걸 기다리다 500("This promise was created by a request that has since ended")이 됐다.
// 내용 갱신은 매일 06:10 수집 뒤 재배포로 하고, 목록·후기는 화면이 /api 로 받아 덮는다.
// 경위·되돌리는 법: docs/isr-cache.md
export const revalidate = false;

// 6개 분야는 빌드 때 미리 만든다 (없으면 Next 14 가 매 요청 새로 그리는 페이지로 취급)
export function generateStaticParams() {
  return CATEGORY_PAGES.map((c) => ({ slug: c.slug }));
}

/**
 * 배포 때 그리는 카드 수 — 나머지는 방문자가 '더 보기'를 누를 때 받는다(CategoryMore).
 * 2026-12-07: /category/welfare 가 913KB·카드 99개·모바일 높이 29,409px 이었다. 30건이면 200KB 안쪽이다.
 * 2026-12-20: /category/housing 이 그래도 367KB 였다 — `/region/[sido]`(#178)처럼 앞 12건만 그리고
 * 나머지는 '더 보기'로 넘겨 Workers CPU·모바일 전송량을 줄인다.
 */
const FIRST_PAGE = 12;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const page = categoryPageBySlug(slug);
  if (!page) return { title: "페이지를 찾을 수 없어요" };
  const url = `${SITE_URL}/category/${page.slug}`;
  // 사업이 MIN_LISTING_ITEMS 건 미만인 분야는 얇은 페이지라 검색 색인에서 뺀다 (채워지면 자동으로 다시 색인)
  // 조회 실패 때는 색인을 그대로 둔다. 본문과 같은 조회라 캐시를 같이 쓴다.
  const count = await countVisibleProgramsByCategory(page.category).catch(() => null);
  const thin = count !== null && isThinListing(count);
  const title = hubTitle(page.label, count);
  const description = hubDescription({ name: `${page.label} 분야`, count, intro: page.intro });
  return {
    ...(thin ? { robots: { index: false, follow: true } } : {}),
    title,
    description,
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

  // 첫 장도 '더 보기'와 **같은 조회**로 그린다(SQL 날짜 필터·같은 정렬·같은 offset 기준).
  // 예전에는 첫 장만 listProgramsByCategory(날짜 필터 없이 100건 → JS 로 거르기)로 그려서,
  // '더 보기'가 부르는 /api/programs 의 창과 어긋나 앞 장과 다음 장에 같은 카드가 겹쳤다(2026-12-07).
  const [first, total, regionPrograms] = await Promise.all([
    listPrograms({ cat: page.category, sort: "deadline", pageSize: FIRST_PAGE, offset: "0" }),
    countVisibleProgramsByCategory(page.category).catch(() => null),
    listProgramsByCategory(page.category, 100).catch(() => [] as ProgramRecord[]),
  ]);
  const programs = first.records;
  // 헤더 총 건수 — 목록과 같은 공개 조건으로 센다. 세기가 실패하면 예전처럼 목록 길이로 물러난다.
  const totalCount = total ?? regionPrograms.length;
  const url = `${SITE_URL}/category/${page.slug}`;

  // 이 분야 사업이 있는 지역 (전국 공통은 따로 센다) — 앞 100건 기준
  const regionCount: Record<string, number> = {};
  let nationwide = 0;
  for (const p of regionPrograms) {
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
        numberOfItems: totalCount,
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
      {isThinListing(totalCount) && <NoAds />}

      <div className="mb-4">
        <Breadcrumbs label="경로" separator="›" variant="supporting">
        <BreadcrumbItem href="/">홈</BreadcrumbItem>
<BreadcrumbItem isCurrent>{page.label} 지원사업</BreadcrumbItem>
      </Breadcrumbs>
      </div>

      <header className="mb-6">
        <Heading level={1} className="flex items-center gap-2">
          <CategoryIcon name={page.category} className="h-6 w-6" />
          {page.label} 정부지원사업 모음
        </Heading>
        <Text as="p" display="block" color="secondary" className="mt-2 max-w-2xl text-[15px] leading-[1.75]">{page.intro}</Text>
        <Text as="p" display="block" color="secondary" className="mt-3">
          지금 볼 수 있는 {page.label} 지원은 <strong className="text-[var(--text)]">{totalCount}건</strong>이에요
          {nationwide > 0 && <> (전국 공통 {nationwide}건 포함)</>}.
        </Text>
      </header>

      {/* 다른 분야 */}
      <nav aria-label="다른 분야" className="mb-6 flex flex-wrap gap-2">
        {CATEGORY_PAGES.map((c) => (
          <Button
            key={c.slug}
            href={`/category/${c.slug}`}
            aria-current={c.slug === page.slug ? "page" : undefined}
            variant={c.slug === page.slug ? "primary" : "secondary"}
            label={c.label}
            className="min-h-[44px] shrink-0"
          />
        ))}
      </nav>

      {totalCount === 0 ? (
        <EmptyState
          headingLevel={2}
          title={`아직 모아둔 ${page.label} 지원이 없어요. 곧 채워 넣을게요.`}
          actions={<Button href="/" label="전체 지원 보기" />}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {programs.slice(0, FIRST_PAGE).map((rec, i) => (
            <Fragment key={rec.id}>
              <ProgramCard data={rec} />
              {showsListAdAfter(i, programs.length) && (
                <div className="col-span-full">
                  <AdGate surface="grid" slot="list-feed" className="ad-banner-wrap ad-infeed" />
                </div>
              )}
            </Fragment>
          ))}
        </div>
      )}

      {totalCount > FIRST_PAGE && (
        <CategoryMore category={page.category} startOffset={FIRST_PAGE} excludeIds={programs.map((p) => p.id)} />
      )}

      {/* 분야가 다른 사이트와 이어지는 자리 — 주거는 공공임대, 창업은 소상공인 정책자금 */}
      {(page.slug === "housing" || page.slug === "startup") && (
        <div className="mt-10">
          <MoaCrossLink kind={page.slug === "housing" ? "housing" : "startup"} />
        </div>
      )}

      <div className="mt-10">
        <AlertCta topic={page.label} />
      </div>

      {/* 지역별로 보기 — 이 분야 글이 있는 시도만 (없는 곳은 빈 화면으로 보내게 된다) */}
      {SIDO_LIST.some((s) => regionCount[s]) && <section className="mt-12 border-t border-[var(--border)] pt-8">
        <Heading level={2} className="mb-3">지역별로 보기</Heading>
        <div className="flex flex-wrap gap-2">
          {SIDO_LIST.filter((s) => regionCount[s]).map((sido) => (
            <Button
              key={sido}
              href={`/region/${encodeURIComponent(sido)}?cat=${encodeURIComponent(page.category)}`}
              label={sido}
              endContent={<Badge variant="info" label={regionCount[sido]} />}
              className="min-h-[44px] shrink-0"
            />
          ))}
        </div>
      </section>}
    </div>
  );
}
