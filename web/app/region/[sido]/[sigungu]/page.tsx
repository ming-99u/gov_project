/**
 * 시·군·구 지원사업 허브 — /region/경남/의령군
 * "의령군 지원금", "포천시 지원사업" 같은 지역 검색어의 입구. 그 시군구 전용 사업 + 시도 전체 사업을 마감 순으로.
 * 건수가 적으면(lib/ad-policy.ts MIN_LISTING_ITEMS) 광고를 거두고 색인에서 뺀다.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import ProgramCard from "@/components/ProgramCard";
import AdGate from "@/components/AdGate";
import NoAds from "@/components/NoAds";
import AlertCta from "@/components/AlertCta";
import { listProgramsBySigungu } from "@/lib/db";
import { isThinListing, LIST_AD_AFTER } from "@/lib/ad-policy";
import { sigunguListFor } from "@/lib/sigungu";
import { SIDO_LIST, SITE_NAME, SITE_URL } from "@/lib/site";
import { CALC_BASE_YEAR } from "@/lib/seo";

export const revalidate = 300;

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
    keywords: [`${sigungu} 지원금`, `${sigungu} 지원사업`, `${sigungu} 복지`, `${sigungu} 출산지원금`, `${sigungu} 청년 지원`],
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
          {withAd && LIST_AD_AFTER.has(i) && i + 1 < items.length && (
            <div className="col-span-full">
              <AdGate surface="grid" slot="list-feed" className="ad-banner-wrap" />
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

      <nav aria-label="경로" className="mb-4 text-[14px] text-[var(--text-subtle)]">
        <Link href="/" className="hover:text-[var(--text)]">홈</Link>
        <span className="mx-1.5">›</span>
        <Link href={`/region/${encodeURIComponent(sido)}`} className="hover:text-[var(--text)]">{sido}</Link>
        <span className="mx-1.5">›</span>
        <span className="text-[var(--text-muted)]">{sigungu}</span>
      </nav>

      <header className="mb-6">
        <h1 className="text-2xl font-bold text-[var(--text)]" style={{ letterSpacing: "-0.03em" }}>
          {sigungu} 지원금·지원사업
        </h1>
        <p className="mt-2 max-w-2xl text-[15px] leading-[1.75] text-[var(--text-muted)]">
          {sido} {sigungu}에 사는 분이 받을 수 있는 지원을 모았어요. {sigungu}에서만 받을 수 있는 지원과 {sido} 어디서나 받을 수 있는 지원을
          나눠서, 마감이 가까운 순서로 보여 드려요. 공고는 매일 새로 확인하고, 마감이 지난 지원은 빼요.
        </p>
        <p className="mt-3 text-[14px] text-[var(--text-subtle)]">
          지금 신청할 수 있는 지원 <strong className="text-[var(--text)]">{total}건</strong> ({sigungu} 전용 {local.length}건 · {sido} 전체 {sidoWide.length}건)
        </p>
      </header>

      <section className="mb-10" aria-labelledby="local">
        <h2 id="local" className="mb-3 text-lg font-bold text-[var(--text)]">{sigungu}에서만 받을 수 있어요</h2>
        {local.length ? grid(local, true) : (
          <p className="rounded-xl border border-[var(--border)] bg-white px-4 py-6 text-center text-sm text-[var(--text-subtle)]">
            아직 모아 둔 {sigungu} 전용 지원이 없어요. 아래 {sido} 전체 지원을 확인해 보세요.
          </p>
        )}
      </section>

      {sidoWide.length > 0 && (
        <section className="mb-10" aria-labelledby="sido-wide">
          <h2 id="sido-wide" className="mb-3 text-lg font-bold text-[var(--text)]">{sido} 어디서나 받을 수 있어요</h2>
          {grid(sidoWide, false)}
        </section>
      )}

      <div className="mb-10">
        <AlertCta topic={sigungu} />
      </div>

      <section className="border-t border-[var(--border)] pt-8">
        <h2 className="mb-3 text-sm font-semibold text-[var(--text-muted)]">{sido} 다른 시·군·구</h2>
        <div className="flex flex-wrap gap-2">
          {others.map((s) => (
            <Link
              key={s}
              href={`/region/${encodeURIComponent(sido)}/${encodeURIComponent(s)}`}
              className="rounded-full border border-[var(--border)] bg-white px-3 py-1.5 text-xs text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text)]"
            >
              {s}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
