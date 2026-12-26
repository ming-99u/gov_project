/**
 * 시·군·구 지원사업 허브 — /region/경남/의령군
 * "의령군 지원금", "포천시 지원사업" 같은 지역 검색어의 입구. 그 시군구 전용 사업 + 시도 전체 사업을 마감 순으로.
 * 건수가 적으면(lib/ad-policy.ts MIN_LISTING_ITEMS) 광고를 거두고 색인에서 뺀다.
 */
import { Breadcrumbs, BreadcrumbItem } from "@astryxdesign/core/Breadcrumbs";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import ProgramCard from "@/components/ProgramCard";
import AdGate from "@/components/AdGate";
import NoAds from "@/components/NoAds";
import AlertCta from "@/components/AlertCta";
import { countProgramsByDistrict, listProgramsBySigungu } from "@/lib/db";
import { isThinListing, showsListAdAfter } from "@/lib/ad-policy";
import { sigunguListFor } from "@/lib/sigungu";
import { SIDO_LIST, SITE_NAME, SITE_URL } from "@/lib/site";
import { CALC_BASE_YEAR } from "@/lib/seo";

// 2026-12-03: 시간 갱신(ISR)을 끄고 배포 때 만든 HTML 을 그대로 쓴다.
// 5분·30분 갱신이던 때 이 화면이 간헐 500 이었다 — 캐시가 지난 뒤의 재생성이 Workers 무료 CPU
// 10ms 를 넘겨 죽으면 Next 의 요청 간 중복제거 프로미스가 끝나지 않은 채 남고, 다음 요청이
// 그걸 기다리다 500("This promise was created by a request that has since ended")이 됐다.
// 내용 갱신은 매일 06:10 수집 뒤 재배포로 하고, 목록·후기는 화면이 /api 로 받아 덮는다.
// 경위·되돌리는 법: docs/isr-cache.md
export const revalidate = false;

function resolve(params: { sido: string; sigungu: string }) {
  const sido = decodeURIComponent(params.sido);
  const sigungu = decodeURIComponent(params.sigungu);
  if (!SIDO_LIST.includes(sido) || !sigunguListFor(sido).includes(sigungu)) return null;
  return { sido, sigungu };
}

/**
 * 얇은 허브 — 광고 없음 + noindex. 전용 사업이 0건이면 시도 전체 목록과 같은 내용이 시군구마다 반복되므로 얇은 페이지로 본다.
 * (사이트맵도 같은 기준: app/api/sitemap)
 */
function hubIsThin(localCount: number, total: number): boolean {
  return localCount === 0 || isThinListing(total);
}

const hubUrl = (sido: string, sigungu: string) =>
  `${SITE_URL}/region/${encodeURIComponent(sido)}/${encodeURIComponent(sigungu)}`;

type Params = { sido: string; sigungu: string };

/**
 * 배포 때 색인 대상 시군구 허브를 미리 그려 둔다 — 첫 방문 요청에서 렌더하지 않게(Workers CPU 절약, 2026-12-26).
 * 사이트맵(app/api/sitemap)과 같은 기준으로 고른다: 시군구 전용 글이 1건 이상이고, 전용+시도 전체가
 * 얇은 목록 기준(isThinListing)을 넘는 곳만. 빠진 시군구는 첫 요청 때 그려진다(dynamicParams 기본값).
 * DB 를 못 읽으면 미리 그리기를 건너뛴다 — 배포 자체가 실패하지 않게(region/[sido] 와 같은 태도).
 */
export async function generateStaticParams(): Promise<Params[]> {
  const districts = await countProgramsByDistrict().catch(() => ({} as Record<string, Record<string, number>>));
  return SIDO_LIST.flatMap((sido) => {
    const counts = districts[sido] ?? {};
    const sidoWide = counts[""] ?? 0;
    return sigunguListFor(sido)
      .filter((sigungu) => (counts[sigungu] ?? 0) > 0 && !isThinListing((counts[sigungu] ?? 0) + sidoWide))
      .map((sigungu) => ({ sido, sigungu }));
  });
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const r = resolve(await params);
  if (!r) return { title: "페이지를 찾을 수 없어요" };
  const { sido, sigungu } = r;
  const data = await listProgramsBySigungu(sido, sigungu).catch(() => null);
  const count = data ? data.local.length + data.sidoWide.length : null;
  const thin = data !== null && hubIsThin(data.local.length, count!);
  const title = `${sigungu} 지원금·지원사업 ${CALC_BASE_YEAR} (${sido})`;
  const description = data
    ? `${sido} ${sigungu}에 사는 분이 받을 수 있는 지원사업 ${count}건을 마감이 가까운 순서로 모았어요. ${sigungu} 전용 지원 ${data.local.length}건과 ${sido} 전체 지원 ${data.sidoWide.length}건을 매일 새로 확인해요.`
    : `${sido} ${sigungu}에 사는 분이 받을 수 있는 지원사업을 마감이 가까운 순서로 모았어요.`;
  const url = hubUrl(sido, sigungu);
  return {
    ...(thin ? { robots: { index: false, follow: true } } : {}),
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, siteName: SITE_NAME, images: [{ url: `${SITE_URL}/og-default.png`, width: 1200, height: 630 }] },
  };
}

export default async function SigunguHub({ params }: { params: Promise<Params> }) {
  const r = resolve(await params);
  if (!r) notFound();
  const { sido, sigungu } = r;
  const { local, sidoWide } = await listProgramsBySigungu(sido, sigungu);
  const total = local.length + sidoWide.length;
  const others = sigunguListFor(sido).filter((s) => s !== sigungu);

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        name: `${sigungu} 지원사업`,
        url: hubUrl(sido, sigungu),
        about: { "@type": "AdministrativeArea", name: `${sido} ${sigungu}` },
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: total,
          itemListElement: [...local, ...sidoWide]
            .filter((p) => p.fields.슬러그)
            .slice(0, 50)
            .map((p, i) => ({ "@type": "ListItem", position: i + 1, name: p.fields.사업명, url: `${SITE_URL}/post/${encodeURIComponent(p.fields.슬러그!)}` })),
        },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "홈", item: SITE_URL },
          { "@type": "ListItem", position: 2, name: `${sido} 지원사업`, item: `${SITE_URL}/region/${encodeURIComponent(sido)}` },
          { "@type": "ListItem", position: 3, name: `${sigungu} 지원사업`, item: hubUrl(sido, sigungu) },
        ],
      },
    ],
  };

  const grid = (items: typeof local, withAd: boolean) => (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((p, i) => (
        <div key={p.id} className="contents">
          <ProgramCard data={p} />
          {withAd && showsListAdAfter(i, items.length) && (
            <div className="col-span-full">
              <AdGate surface="grid" slot="list-feed" className="ad-banner-wrap ad-infeed" />
            </div>
          )}
        </div>
      ))}
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      {hubIsThin(local.length, total) && <NoAds />}

      <div className="mb-4">
        <Breadcrumbs label="경로" separator="›" variant="supporting">
        <BreadcrumbItem href="/">홈</BreadcrumbItem>
<BreadcrumbItem href={`/region/${encodeURIComponent(sido)}`}>{sido}</BreadcrumbItem>
<BreadcrumbItem isCurrent>{sigungu}</BreadcrumbItem>
      </Breadcrumbs>
      </div>

      <header className="mb-6">
        <Heading level={1}>
          {sigungu} 지원금·지원사업
        </Heading>
        <Text as="p" display="block" color="secondary" className="mt-2 max-w-2xl text-[15px] leading-[1.75]">
          {sido} {sigungu}에 사는 분이 받을 수 있는 지원을 모았어요. {sigungu}에서만 받을 수 있는 지원과 {sido} 어디서나 받을 수 있는 지원을
          나눠서, 마감이 가까운 순서로 보여 드려요. 공고는 매일 새로 확인하고, 마감이 지난 지원은 빼요.
        </Text>
        <Text as="p" display="block" color="secondary" className="mt-3">
          지금 신청할 수 있는 지원 <strong className="text-[var(--text)]">{total}건</strong> ({sigungu} 전용 {local.length}건 · {sido} 전체 {sidoWide.length}건)
        </Text>
      </header>

      <section className="mb-10" aria-labelledby="local">
        <Heading level={2} id="local" className="mb-3">{sigungu}에서만 받을 수 있어요</Heading>
        {local.length ? grid(local, true) : (
          <Card elevation="low" padding={6}>
            <Text as="p" display="block" justify="center" color="secondary">
              아직 모아 둔 {sigungu} 전용 지원이 없어요. 아래 {sido} 전체 지원을 확인해 보세요.
            </Text>
          </Card>
        )}
      </section>

      {sidoWide.length > 0 && (
        <section className="mb-10" aria-labelledby="sido-wide">
          <Heading level={2} id="sido-wide" className="mb-3">{sido} 어디서나 받을 수 있어요</Heading>
          {grid(sidoWide, false)}
        </section>
      )}

      <div className="mb-10">
        <AlertCta topic={sigungu} />
      </div>

      <section className="border-t border-[var(--border)] pt-8">
        <Heading level={2} className="mb-3">{sido} 다른 시·군·구</Heading>
        <div className="flex flex-wrap gap-2">
          {others.map((s) => (
            <Button key={s} href={`/region/${encodeURIComponent(sido)}/${encodeURIComponent(s)}`} label={s} className="shrink-0" />
          ))}
        </div>
      </section>
    </div>
  );
}
