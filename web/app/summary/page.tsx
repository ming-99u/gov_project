import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumbs, BreadcrumbItem } from "@astryxdesign/core/Breadcrumbs";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { countProgramsByRegionCategory } from "@/lib/db";
import { SIDO_LIST } from "@/lib/regions";
import { SITUATIONS, summaryHref, summaryIndexable } from "@/lib/summary-hubs";
import { SITE_NAME, SITE_URL } from "@/lib/site";

/**
 * 지역별 총정리 목차 (/summary) — 시도 × 상황 페이지(/summary/서울-출산)로 들어가는 입구.
 *
 * 2026-12-17: 검색은 "서울 출산 지원금"처럼 지역+상황으로 들어온다. 목차 자체도 그 조합을
 * 건수와 함께 보여 주어, 사람이 자기 지역·상황을 바로 찾고 검색엔진도 링크를 따라 내려가게 한다.
 * 배포 때 만든 HTML 을 그대로 쓴다(revalidate=false, docs/isr-cache.md).
 */
export const revalidate = false;

export const metadata: Metadata = {
  title: "지역별 복지·지원금 총정리 — 시도×상황 한 번에",
  description:
    "서울 출산 지원금부터 경기 청년 월세까지 — 시도와 상황(출산·육아·청년·주거·창업·생활)으로 묶어 지금 신청할 수 있는 지원과 전국 제도를 한 화면에 정리했어요.",
  alternates: { canonical: `${SITE_URL}/summary` },
  openGraph: {
    title: "지역별 복지·지원금 총정리",
    description: "시도와 상황으로 묶어 지금 신청할 수 있는 지원을 모았어요.",
    url: `${SITE_URL}/summary`,
    siteName: SITE_NAME,
    locale: "ko_KR",
    type: "website",
    images: [{ url: `${SITE_URL}/og-default.png`, width: 1200, height: 630 }],
  },
};

export default async function SummaryIndexPage() {
  const grid = await countProgramsByRegionCategory().catch(() => ({} as Record<string, Record<string, number>>));
  const national = grid["전국"] ?? {};
  // 색인 대상(기준 건수 이상) 조합만 목록에 올린다 — 얇은 조합은 페이지는 있어도 색인하지 않는다
  const combos = SITUATIONS.map((situation) => {
    const regions = SIDO_LIST.map((sido) => ({ sido, count: grid[sido]?.[situation.category] ?? 0 }))
      .filter((r) => summaryIndexable(r.count, national[situation.category] ?? 0))
      .sort((a, b) => b.count - a.count);
    return { situation, regions, national: national[situation.category] ?? 0 };
  });

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        name: "지역별 복지·지원금 총정리",
        url: `${SITE_URL}/summary`,
        inLanguage: "ko-KR",
        isPartOf: { "@type": "WebSite", name: SITE_NAME, url: SITE_URL },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "홈", item: SITE_URL },
          { "@type": "ListItem", position: 2, name: "지역별 총정리", item: `${SITE_URL}/summary` },
        ],
      },
    ],
  };

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="mx-auto max-w-5xl px-4 py-10">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

        <div className="mb-4">
          <Breadcrumbs label="위치" separator="›" variant="supporting">
            <BreadcrumbItem href="/">홈</BreadcrumbItem>
            <BreadcrumbItem isCurrent>지역별 총정리</BreadcrumbItem>
          </Breadcrumbs>
        </div>

        <header className="mb-8">
          <Badge variant="neutral" label="검색으로 찾는 조합" />
          <Heading level={1}>지역별 복지·지원금 총정리</Heading>
          <p className="mt-2 text-[15px] leading-[1.8] text-[var(--text-muted)]">
            지원금은 &ldquo;우리 지역에서, 지금&rdquo; 받을 수 있는지가 제일 궁금하죠. 시도와 상황(출산·육아·청년·주거·창업·생활)으로
            묶어, 지금 신청할 수 있는 지자체 사업과 전국 제도를 함께 정리했습니다. 각 목록은 마감이 가까운 순서이고, 개별 공고로 바로
            이어집니다.
          </p>
        </header>

        <div className="space-y-4">
          {combos.map(({ situation, regions, national: nationalCount }) => (
            <Card key={situation.key} elevation="low" padding={5}>
              <div className="mb-2 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="h-[3px] w-5 rounded-full" style={{ background: situation.color }} aria-hidden="true" />
                  <Heading level={2}>{situation.label}</Heading>
                </div>
                {nationalCount > 0 && <Badge variant="info" label={`전국 ${nationalCount}건`} />}
              </div>
              <p className="mb-3 text-[14px] leading-relaxed text-[var(--text-muted)]">{situation.short}</p>
              {regions.length === 0 ? (
                <p className="text-[13.5px] text-[var(--text-subtle)]">
                  아직 이 상황으로 묶을 만큼 공고가 모이지 않았어요. 수집이 쌓이면 자동으로 열립니다.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {regions.map((r) => (
                    <Button
                      key={r.sido}
                      href={summaryHref(r.sido, situation.key)}
                      label={`${r.sido} ${r.count}`}
                      variant="secondary"
                      className="shrink-0"
                    />
                  ))}
                </div>
              )}
            </Card>
          ))}
        </div>

        <Card elevation="low" padding={5} className="mt-8">
          <Heading level={2} className="mb-2">
            지역 전체 목록이 필요할 때
          </Heading>
          <p className="mb-3 text-[15px] text-[var(--text-muted)]">
            상황으로 나누지 않고 그 지역 지원사업을 모두 보려면 지역 페이지에서 확인하세요. 시·군·구 단위로도 볼 수 있습니다.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button href="/region/%EC%84%9C%EC%9A%B8" label="서울 전체 보기" variant="ghost" className="shrink-0" />
            <Button href="/region/%EA%B2%BD%EA%B8%B0" label="경기 전체 보기" variant="ghost" className="shrink-0" />
            <Button href="/open" label="지금 신청 가능한 지원 전체" variant="ghost" className="shrink-0" />
            <Link href="/guide" className="self-center text-[13.5px] font-semibold text-[var(--accent-dark)] underline underline-offset-2">
              상황별 신청 순서 가이드 →
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
