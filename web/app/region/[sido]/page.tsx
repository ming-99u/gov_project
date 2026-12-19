import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import Link from "next/link";
import RegionProgramList from "@/components/RegionProgramList";
import { isThinListing } from "@/lib/ad-policy";
import { listPrograms, countProgramsByCategoryInRegion, countProgramsByDistrict, countVisibleProgramsByRegion, listProgramsByRegion, type ProgramRecord } from "@/lib/db";
import { SITUATIONS, summaryHref } from "@/lib/summary-hubs";
import { sigunguListFor } from "@/lib/sigungu";
import { normalizeSido, SIDO_LIST } from "@/lib/regions";
import AlertCta from "@/components/AlertCta";
import { hubDescription, hubTitle } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";

// 배포 때 만든 HTML 을 그대로 보낸다(시간 갱신 없음, docs/isr-cache.md).
// 분야 탭의 `?cat=` 은 서버가 읽지 않는다 — 그 목록만 브라우저가 고른다(components/RegionProgramList.tsx).
export const revalidate = false;

/**
 * 배포 때 그리는 카드 수 — 나머지는 방문자가 '더 보기'를 누를 때 `/api/programs` 로 받는다.
 * 2026-12-19 점검: `/region/경기` HTML 이 566KB(카드 50장, 카드 한 장 5~6KB)였다. 앞 12장만 그리면
 * 목록이 차지하던 300KB 가 70KB 안쪽으로 줄고, 화면은 '더 보기'로 그 지역 전체(경기 103건)를 끝까지 본다.
 * 카드가 한 장도 없는 지역은 첫 장이 비어 '더 보기'부터 보이므로, 그때는 첫 화면이 곧 전체다.
 */
const FIRST_PAGE = 12;

/**
 * 배포 때 지역 허브를 모두 그려 둔다 — 첫 방문 요청에서 렌더하지 않게(Workers CPU 절약).
 *
 * 빌드 때 DB 를 못 읽으면 미리 그리기를 건너뛴다 — 그러면 각 지역 허브는 첫 요청 때 그려진다(예전과 같다).
 * DB 가 잠깐 막혔다고 배포 자체가 실패하지 않게 하는 안전장치다(post/[slug] 의 generateStaticParams 와 같은 태도).
 */
export async function generateStaticParams() {
  const reachable = await listProgramsByRegion(SIDO_LIST[0], null, 1).then(() => true).catch(() => false);
  return reachable ? SIDO_LIST.map((sido) => ({ sido })) : [];
}


export async function generateMetadata({
  params,
}: {
  params: Promise<{ sido: string }>;
}): Promise<Metadata> {
  const { sido: sidoParam } = await params;
  const sido = decodeURIComponent(sidoParam);
  if (!SIDO_LIST.includes(sido)) return { title: "페이지를 찾을 수 없어요" };
  const siteUrl = SITE_URL;
  // ?cat= 과 무관하게 시도 전체로 판정·설명 (쿼리별로 noindex·설명이 바뀌지 않게). 5건 미만이면 얇은 페이지라 색인에서 뺀다
  const [count, byCategory, districtCounts] = await Promise.all([
    // 행을 받아 length 를 보면 배포마다 500행을 헛되게 읽는다 — 세기만 한다(head count, 2026-12-17)
    countVisibleProgramsByRegion(sido).catch(() => null),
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
    openGraph: {
      title,
      description,
      url: `${siteUrl}/region/${sido}`,
      siteName: "복지모아",
      images: [{ url: `${siteUrl}/og-default.png`, width: 1200, height: 630 }],
    },
    alternates: { canonical: `${siteUrl}/region/${sido}` },
  };
}

export default async function RegionPage({ params }: { params: Promise<{ sido: string }> }) {
  const { sido: sidoParam } = await params;
  const sido = decodeURIComponent(sidoParam);
  if (!SIDO_LIST.includes(sido)) notFound();

  // 분야와 무관한 그 지역 전체 — 걸러 내는 일은 브라우저가 `?cat=` 으로 한다.
  // 첫 장은 '더 보기'(/api/programs)와 **같은 조회·같은 정렬**로 그린다 — 창이 어긋나 같은 카드가 두 번 붙지 않게.
  const [first, total] = await Promise.all([
    listPrograms({ region: sido, sort: "deadline", pageSize: FIRST_PAGE, offset: "0" }).catch(
      () => ({ records: [] as ProgramRecord[], offset: undefined })
    ),
    countVisibleProgramsByRegion(sido).catch(() => 0),
  ]);
  const programs = first.records;
  const totalCount = Math.max(total, programs.length);

  // 카테고리별 건수
  const counts = await countProgramsByCategoryInRegion(sido);

  const otherRegions = SIDO_LIST.filter((s) => s !== sido);

  // 시·군·구 허브 — 전용 사업이 있는 곳을 앞에
  const districtCounts = (await countProgramsByDistrict().catch(() => ({} as Record<string, Record<string, number>>)))[normalizeSido(sido) ?? sido] ?? {};
  const sigungus = [...sigunguListFor(sido)].sort((a, b) => (districtCounts[b] ?? 0) - (districtCounts[a] ?? 0));

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* 헤더 */}
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-2">
            <Link href="/" className="text-sm text-[var(--text-subtle)] hover:text-[var(--text)] transition-colors">
              ← 전체 지원사업
            </Link>
          </div>
          <Heading level={1}>
            {sido} 지역 지원사업
          </Heading>
          <Text as="p" display="block" color="secondary" className="mt-1">
            {sido} 지역에서 신청 가능한 정부지원사업을 한눈에 확인하세요
          </Text>
        </div>

        {/* 분야 탭 · 결과 수 · 카드 그리드 — `?cat=` 으로 정해지는 부분은 브라우저가 고른다 */}
        <RegionProgramList
          sido={sido}
          programs={programs}
          counts={counts}
          total={totalCount}
          emptyTitle="아직 이 조건에 맞는 지원사업이 없어요."
        />

        {/* 시·군·구별 허브 */}
        {sigungus.length > 1 && (
          <section className="mt-12 pt-8 border-t border-[var(--border)]">
            <Heading level={2} className="mb-3">{sido} 시·군·구별 지원사업</Heading>
            <div className="flex flex-wrap gap-2">
              {sigungus.map((s) => (
                <Button
                  key={s}
                  href={`/region/${encodeURIComponent(sido)}/${encodeURIComponent(s)}`}
                  label={s}
                  endContent={districtCounts[s] ? <Badge variant="info" label={districtCounts[s]} /> : undefined}
                  className="shrink-0"
                />
              ))}
            </div>
          </section>
        )}

        {/* 상황별 총정리 (2026-12-17) — 이 지역의 출산·육아·청년·주거…를 건수와 함께 */}
        <section className="mt-12 pt-8 border-t border-[var(--border)]">
          <Heading level={2} className="mb-1">{sido} 상황별 지원금 총정리</Heading>
          <p className="mb-3 text-[14px] leading-relaxed text-[var(--text-muted)]">
            출산·육아·청년·주거처럼 상황으로 나눠 보면, 우리 지역에서 지금 받을 수 있는 지원과 전국 제도를 함께 볼 수 있어요.
          </p>
          <div className="flex flex-wrap gap-2">
            {/* 이 지역에 글이 있는 상황만 — 0건 조합은 색인하지도 않으므로 내부 링크도 걸지 않는다 */}
            {SITUATIONS.filter((situation) => (counts[situation.category] ?? 0) > 0).map((situation) => (
              <Button
                key={situation.key}
                href={summaryHref(sido, situation.key)}
                label={`${situation.chip} 총정리`}
                endContent={<Badge variant="info" label={counts[situation.category] ?? 0} />}
                className="shrink-0"
              />
            ))}
          </div>
        </section>

        <div className="mt-10">
          <AlertCta topic={sido} />
        </div>

        {/* 다른 지역 링크 */}
        <div className="mt-12 pt-8 border-t border-[var(--border)]">
          <Heading level={2} className="mb-3">다른 지역 지원사업 보기</Heading>
          <div className="flex flex-wrap gap-2">
            {otherRegions.map((region) => (
              <Button key={region} href={`/region/${encodeURIComponent(region)}`} label={region} className="shrink-0" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
