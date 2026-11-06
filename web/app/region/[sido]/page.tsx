import { Fragment } from "react";
import { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import ProgramCard from "@/components/ProgramCard";
import AdGate from "@/components/AdGate";
import { LIST_AD_AFTER } from "@/lib/ad-policy";
import NoAds from "@/components/NoAds";
import { isThinListing } from "@/lib/ad-policy";
import RegionCategoryTabs from "@/components/RegionCategoryTabs";
import { listProgramsByRegion, countProgramsByCategoryInRegion, countProgramsByDistrict } from "@/lib/db";
import { sigunguListFor } from "@/lib/sigungu";
import { normalizeSido } from "@/lib/regions";
import AlertCta from "@/components/AlertCta";
import { hubDescription, hubTitle } from "@/lib/seo";
import { CATEGORIES } from "@/lib/constants";
import { SITE_URL } from "@/lib/site";

// ?cat= 을 읽어서 요청마다 그리지만, DB 조회는 5분 캐시(publicDb)를 쓴다
export const revalidate = 300;

const SIDO_LIST = [
  "서울", "경기", "부산", "인천", "대구", "광주", "대전",
  "울산", "세종", "강원", "충북", "충남", "전북", "전남",
  "경북", "경남", "제주",
];

export async function generateMetadata({
  params,
}: {
  params: { sido: string };
}): Promise<Metadata> {
  const sido = decodeURIComponent(params.sido);
  if (!SIDO_LIST.includes(sido)) return { title: "페이지를 찾을 수 없어요" };
  const siteUrl = SITE_URL;
  // ?cat= 과 무관하게 시도 전체로 판정·설명 (쿼리별로 noindex·설명이 바뀌지 않게). 5건 미만이면 얇은 페이지라 색인에서 뺀다
  const [count, byCategory, districtCounts] = await Promise.all([
    listProgramsByRegion(sido, null, 500).then((r) => r.length).catch(() => null),
    countProgramsByCategoryInRegion(sido).catch(() => ({} as Record<string, number>)),
    countProgramsByDistrict().then((d) => d[normalizeSido(sido) ?? sido] ?? {}).catch(() => ({} as Record<string, number>)),
  ]);
  const thin = count !== null && isThinListing(count);
  const title = hubTitle(sido, count);
  const description = hubDescription({
    name: sido,
    count,
    byCategory,
    districts: Object.keys(districtCounts).filter((k) => k && districtCounts[k] > 0).length,
  });
  return {
    ...(thin ? { robots: { index: false, follow: true } } : {}),
    title,
    description,
    keywords: [`${sido} 지원사업`, `${sido} 복지`, `${sido} 지원금`, `${sido} 정부지원`, `${sido} 보조금`],
    openGraph: {
      title,
      description,
      url: `${siteUrl}/region/${sido}`,
      siteName: "복지알리미",
      images: [{ url: `${siteUrl}/og-default.png`, width: 1200, height: 630 }],
    },
    alternates: { canonical: `${siteUrl}/region/${sido}` },
  };
}

export default async function RegionPage({
  params,
  searchParams,
}: {
  params: { sido: string };
  searchParams: { cat?: string };
}) {
  const sido = decodeURIComponent(params.sido);
  if (!SIDO_LIST.includes(sido)) notFound();

  const activeCat = searchParams.cat && (CATEGORIES as readonly string[]).includes(searchParams.cat)
    ? searchParams.cat
    : "전체";

  const programs = await listProgramsByRegion(
    sido,
    activeCat === "전체" ? null : activeCat,
    50
  );

  // 카테고리별 건수
  const counts = await countProgramsByCategoryInRegion(sido);

  const otherRegions = SIDO_LIST.filter((s) => s !== sido);

  // 시·군·구 허브 — 전용 사업이 있는 곳을 앞에
  const districtCounts = (await countProgramsByDistrict().catch(() => ({} as Record<string, Record<string, number>>)))[normalizeSido(sido) ?? sido] ?? {};
  const sigungus = [...sigunguListFor(sido)].sort((a, b) => (districtCounts[b] ?? 0) - (districtCounts[a] ?? 0));

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      {/* 보이는 목록이 얇으면 광고를 거둔다 (lib/ad-policy.ts) */}
      {isThinListing(programs.length) && <NoAds />}
      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* 헤더 */}
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-2">
            <Link href="/" className="text-sm text-[var(--text-subtle)] hover:text-[var(--text)] transition-colors">
              ← 전체 지원사업
            </Link>
          </div>
          <h1 className="text-2xl font-bold text-[var(--text)]" style={{ letterSpacing: "-0.03em" }}>
            {sido} 지역 지원사업
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            {sido} 지역에서 신청 가능한 정부지원사업을 한눈에 확인하세요
          </p>
        </div>

        {/* 카테고리 탭 */}
        <div className="mb-6">
          <RegionCategoryTabs activeCat={activeCat} counts={counts} />
        </div>

        {/* 결과 수 */}
        <p className="text-xs text-[var(--text-subtle)] mb-4">
          {activeCat === "전체" ? `${sido} 전체` : `${sido} · ${activeCat}`} {programs.length}건
        </p>

        {/* 카드 그리드 */}
        {programs.length === 0 ? (
          <div className="text-center py-20 text-[var(--text-subtle)]">
            <p className="text-sm">아직 이 조건에 맞는 지원사업이 없어요.</p>
            <Link href={`/region/${encodeURIComponent(sido)}`} className="text-xs mt-2 inline-block underline">
              전체 보기
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {programs.map((rec, i) => (
              <Fragment key={rec.id}>
                <ProgramCard data={rec as Parameters<typeof ProgramCard>[0]["data"]} />
                {/* 모바일: 4번째마다, 데스크탑: 9번째마다 광고 */}
                {LIST_AD_AFTER.has(i) && (
                  <div className="col-span-full">
                    <AdGate surface="grid" slot="list-feed" className="ad-banner-wrap" />
                  </div>
                )}
              </Fragment>
            ))}
          </div>
        )}

        {/* 시·군·구별 허브 */}
        {sigungus.length > 1 && (
          <section className="mt-12 pt-8 border-t border-[var(--border)]">
            <h2 className="text-sm font-semibold text-[var(--text-muted)] mb-3">{sido} 시·군·구별 지원사업</h2>
            <div className="flex flex-wrap gap-2">
              {sigungus.map((s) => (
                <Link
                  key={s}
                  href={`/region/${encodeURIComponent(sido)}/${encodeURIComponent(s)}`}
                  className="text-xs px-3 py-1.5 rounded-full border border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)] transition-colors bg-white"
                >
                  {s}
                  {districtCounts[s] ? <span className="ml-1 font-semibold text-[#3569e8]">{districtCounts[s]}</span> : null}
                </Link>
              ))}
            </div>
          </section>
        )}

        <div className="mt-10">
          <AlertCta topic={sido} />
        </div>

        {/* 다른 지역 링크 */}
        <div className="mt-12 pt-8 border-t border-[var(--border)]">
          <h2 className="text-sm font-semibold text-[var(--text-muted)] mb-3">다른 지역 지원사업 보기</h2>
          <div className="flex flex-wrap gap-2">
            {otherRegions.map((region) => (
              <Link
                key={region}
                href={`/region/${encodeURIComponent(region)}`}
                className="text-xs px-3 py-1.5 rounded-full border border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)] transition-colors bg-white"
              >
                {region}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
