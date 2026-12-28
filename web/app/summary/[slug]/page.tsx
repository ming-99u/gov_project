import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Breadcrumbs, BreadcrumbItem } from "@astryxdesign/core/Breadcrumbs";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import ProgramCard from "@/components/ProgramCard";
import AdGate from "@/components/AdGate";
import NoAds from "@/components/NoAds";
import AlertCta from "@/components/AlertCta";
import { isThinListing } from "@/lib/ad-policy";
import { countProgramsByRegionCategory, listSummaryPrograms } from "@/lib/db";
import { daysUntil, deadlineEnd } from "@/lib/deadline";
import { normalizeSido, SIDO_LIST } from "@/lib/regions";
import {
  SITUATIONS,
  emphasize,
  parseSummarySlug,
  summaryIndexable,
  summaryDescription,
  summaryHref,
  summaryTitle,
} from "@/lib/summary-hubs";
import { SITE_NAME, SITE_URL } from "@/lib/site";

/**
 * 지역×상황 총정리 — `/summary/서울-출산`.
 *
 * 2026-12-17: 검색 유입을 노리는 묶음 페이지. 같은 지역·같은 상황의 공고를 한 화면에 모으고,
 * 개별 공고·지역 허브·상황 가이드·계산기로 링크를 뻗는다(개별 글이 검색에서 못 받는 롱테일을 받는다).
 *
 * 배포 때 만든 HTML 을 그대로 쓴다 — 시간 갱신을 켜면 재생성이 Workers 무료 CPU 10ms 를 넘겨
 * 그 화면이 500 으로 굳는다(docs/isr-cache.md, 2026-12-03 원칙). 새 글은 매일 재배포에서 들어온다.
 */
export const revalidate = false;
export const dynamicParams = true;

/** 배포 때 그릴 조합 — 기준(summaryIndexable: 지역 3건 이상 + 전체 8건 이상)을 넘는 곳만. DB 를 못 읽으면 첫 요청이 그린다. */
export async function generateStaticParams() {
  const grid = await countProgramsByRegionCategory().catch(() => ({} as Record<string, Record<string, number>>));
  const params: { slug: string }[] = [];
  for (const sido of SIDO_LIST) {
    for (const situation of SITUATIONS) {
      const local = grid[sido]?.[situation.category] ?? 0;
      const national = grid["전국"]?.[situation.category] ?? 0;
      if (summaryIndexable(local, national)) params.push({ slug: `${sido}-${situation.key}` });
    }
  }
  return params;
}

/** 카드 한 장이 걸러진 뒤의 실제 건수 — 판정·설명·구조화 데이터가 같은 숫자를 쓰게 한 곳에서 센다 */
function closingSoon(records: { fields: { 마감일?: string } }[]): number {
  return records.filter((r) => {
    // 카드에는 application_end 가 따로 실리지 않는다 — 마감 문구(deadline)에서 종료일을 읽는다
    const end = deadlineEnd(null, r.fields.마감일 ?? null);
    const days = end ? daysUntil(end) : null;
    return days !== null && days >= 0 && days <= 7;
  }).length;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const parsed = parseSummarySlug(slug);
  if (!parsed || !SIDO_LIST.includes(parsed.sido)) return { title: "페이지를 찾을 수 없어요" };
  const { sido, situation } = parsed;
  const grid = await countProgramsByRegionCategory().catch(() => ({} as Record<string, Record<string, number>>));
  const local = grid[sido]?.[situation.category] ?? 0;
  const national = grid["전국"]?.[situation.category] ?? 0;
  const thin = !summaryIndexable(local, national);
  const title = summaryTitle(sido, situation, local);
  const description = summaryDescription({ sido, situation, local, national, closing: 0 });
  const url = `${SITE_URL}${summaryHref(sido, situation.key)}`;
  return {
    // 얇은 조합(기준 미만)은 화면은 띄우되 색인하지 않는다 — 다른 목록 페이지와 같은 기준
    ...(thin ? { robots: { index: false, follow: true } } : {}),
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      siteName: SITE_NAME,
      locale: "ko_KR",
      type: "website",
      images: [{ url: `${SITE_URL}/og-default.png`, width: 1200, height: 630 }],
    },
  };
}

export default async function SummaryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const parsed = parseSummarySlug(slug);
  if (!parsed) notFound();
  const sidoKey = normalizeSido(parsed.sido);
  if (!sidoKey) notFound();
  const { situation } = parsed;
  const sido = sidoKey;

  const [grid, lists] = await Promise.all([
    countProgramsByRegionCategory().catch(() => ({} as Record<string, Record<string, number>>)),
    listSummaryPrograms(sido, situation.category, { local: 30, national: 12 }),
  ]);
  const localCount = grid[sido]?.[situation.category] ?? 0;
  const nationalCount = grid["전국"]?.[situation.category] ?? 0;
  const total = lists.local.length + lists.national.length;
  const thin = !summaryIndexable(localCount, nationalCount);
  const closing = closingSoon([...lists.local, ...lists.national]);

  // 시·군·구별 분포 — 이 지역 사업 카드에서 센다(따로 조회하지 않는다). 시도 전체 대상(빈 값)은 뺀다.
  const byDistrict = new Map<string, number>();
  for (const card of lists.local) {
    const district = (card.fields.시군구 ?? "").trim();
    if (!district || district === "전체") continue;
    byDistrict.set(district, (byDistrict.get(district) ?? 0) + 1);
  }
  const districts = [...byDistrict.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);

  // 같은 상황, 다른 지역 — 건수 많은 순(막대한 지역이 위로). 현재 지역은 뺀다.
  const otherRegions = SIDO_LIST.filter((s) => s !== sido)
    .map((s) => ({ sido: s, count: grid[s]?.[situation.category] ?? 0 }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const url = `${SITE_URL}${summaryHref(sido, situation.key)}`;
  const title = summaryTitle(sido, situation, localCount);
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        name: title,
        description: summaryDescription({ sido, situation, local: localCount, national: nationalCount, closing }),
        url,
        inLanguage: "ko-KR",
        isPartOf: { "@type": "WebSite", name: SITE_NAME, url: SITE_URL },
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: total,
          itemListElement: [...lists.local, ...lists.national].slice(0, 12).map((p, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: p.fields.사업명,
            url: p.fields.슬러그 ? `${SITE_URL}/post/${encodeURIComponent(p.fields.슬러그)}` : SITE_URL,
          })),
        },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "홈", item: SITE_URL },
          { "@type": "ListItem", position: 2, name: "지역별 총정리", item: `${SITE_URL}/summary` },
          { "@type": "ListItem", position: 3, name: title, item: url },
        ],
      },
      {
        "@type": "FAQPage",
        mainEntity: situation.faqs.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      },
    ],
  };

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="mx-auto max-w-5xl px-4 py-8">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
        {thin && <NoAds />}

        <div className="mb-4">
          <Breadcrumbs label="위치" separator="›" variant="supporting">
            <BreadcrumbItem href="/">홈</BreadcrumbItem>
            <BreadcrumbItem href="/summary">지역별 총정리</BreadcrumbItem>
            <BreadcrumbItem isCurrent>
              {sido} {situation.label}
            </BreadcrumbItem>
          </Breadcrumbs>
        </div>

        <header className="mb-6">
          <span className="mb-2 inline-flex items-center gap-1.5 text-[13px] font-bold" style={{ color: situation.color }}>
            <span className="h-[3px] w-5 rounded-full" style={{ background: situation.color }} aria-hidden="true" />
            {sido} · {situation.chip}
          </span>
          <Heading level={1}>
            {sido} {situation.label} 지원금 총정리
          </Heading>
          <Text as="p" display="block" color="secondary" className="mt-2 leading-[1.8]">
            {/* intro 의 **굵게** 도 check 와 같은 변환을 거친다 — 별표가 글자로 보이지 않게 */}
            <span dangerouslySetInnerHTML={{ __html: emphasize(situation.intro) }} />
          </Text>
        </header>

        {/* 이 화면이 답하는 것 — 건수·마감 임박·시군구 분포를 실제 데이터로 */}
        <section className="mb-8 rounded-[var(--r-lg)] border p-5" style={{ borderColor: `${situation.color}40`, background: `${situation.color}0d` }}>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="info" label={`${sido} 사업 ${localCount}건`} />
            <Badge variant="neutral" label={`전국 제도 ${nationalCount}건`} />
            {closing > 0 && <Badge variant="error" label={`7일 안 마감 ${closing}건`} />}
          </div>
          <p className="mt-3 text-[15px] leading-[1.8] text-[var(--text)]">
            {sido}에서 지금 신청할 수 있는 {situation.label} 지원은 {localCount}건이고, 지역과 상관없이 받을 수 있는 전국 제도가{" "}
            {nationalCount}건이에요. 아래 목록은 마감이 가까운 순서로 놓았습니다.
          </p>
          {districts.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="text-[13px] font-semibold text-[var(--text-subtle)]">시·군·구별</span>
              {districts.map(([name, count]) => (
                <Link
                  key={name}
                  href={`/region/${encodeURIComponent(sido)}/${encodeURIComponent(name)}`}
                  className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[13px] hover:border-[var(--border-strong)]"
                >
                  {name} <span className="text-[var(--text-subtle)]">{count}</span>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* 이 지역 사업 */}
        <section className="mb-10" aria-labelledby="summary-local">
          <div className="mb-3 flex items-end justify-between gap-3">
            <Heading level={2} id="summary-local">
              {sido}에서 신청하는 {situation.label} 지원
            </Heading>
            <Text as="span" size="sm" color="secondary">
              {lists.local.length}건
            </Text>
          </div>
          {lists.local.length === 0 ? (
            <Card elevation="low" padding={5}>
              <p className="text-[14.5px] leading-relaxed text-[var(--text-muted)]">
                지금 이 분야로 접수 중인 {sido} 사업이 없어요. 새 공고가 올라오면 다음 배포부터 여기에 자동으로 모입니다.{" "}
                <Link
                  href={`/?q=${encodeURIComponent(sido + " " + situation.chip)}&all=1`}
                  className="font-semibold text-[var(--accent-dark)] underline underline-offset-2"
                >
                  {sido} {situation.chip} 검색하기 →
                </Link>
              </p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {lists.local.map((program, i) => (
                <div key={program.id} className="contents">
                  <ProgramCard data={program} />
                  {i === 3 && <AdGate surface="grid" slot="list-feed" className="ad-banner-wrap ad-infeed sm:col-span-2" />}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 전국 제도 */}
        {lists.national.length > 0 && (
          <section className="mb-10" aria-labelledby="summary-national">
            <div className="mb-3 flex items-end justify-between gap-3">
              <Heading level={2} id="summary-national">
                지역과 상관없이 받을 수 있는 제도
              </Heading>
              <Text as="span" size="sm" color="secondary">
                {nationalCount}건 중 {lists.national.length}건
              </Text>
            </div>
            <p className="mb-3 text-[13.5px] leading-relaxed text-[var(--text-subtle)]">
              중앙부처가 운영하는 제도예요. {sido}에 살아도 신청할 수 있고, 지자체 사업과 함께 받을 수 있는 경우가 많습니다
              (중복 수혜 조건은 각 공고에서 확인하세요).
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {lists.national.map((program) => (
                <ProgramCard key={program.id} data={program} />
              ))}
            </div>
          </section>
        )}

        {/* 신청 전에 확인할 것 */}
        <section className="mb-10" aria-labelledby="summary-check">
          <Heading level={2} id="summary-check" className="mb-3">
            신청 전에 확인할 것
          </Heading>
          <Card elevation="low" padding={5}>
            <ul className="space-y-2.5">
              {situation.check.map((line) => (
                <li key={line} className="flex gap-2 text-[14.5px] leading-[1.75] text-[var(--text)]">
                  <span aria-hidden="true" className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: situation.color }} />
                  <span dangerouslySetInnerHTML={{ __html: emphasize(line) }} />
                </li>
              ))}
            </ul>
          </Card>
        </section>

        {/* 같은 지역 다른 상황 · 같은 상황 다른 지역 */}
        <section className="mb-10 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Card elevation="low" padding={5}>
            <Heading level={2} className="mb-2">
              {sido}의 다른 상황
            </Heading>
            <div className="flex flex-wrap gap-1.5">
              {/* 이 지역에 글이 있는 상황만 — 0건 조합은 색인도 광고도 하지 않는 얇은 화면이다 */}
              {SITUATIONS.filter((s) => s.key !== situation.key && (grid[sido]?.[s.category] ?? 0) > 0).map((s) => {
                const count = grid[sido]?.[s.category] ?? 0;
                return (
                  <Button
                    key={s.key}
                    href={summaryHref(sido, s.key)}
                    label={`${s.chip} ${count}`}
                    variant="secondary"
                    className="shrink-0"
                  />
                );
              })}
            </div>
            <p className="mt-3 text-[13.5px] text-[var(--text-muted)]">
              <Link href={`/region/${encodeURIComponent(sido)}`} className="font-semibold text-[var(--accent-dark)] underline underline-offset-2">
                {sido} 전체 지원사업 보기 →
              </Link>
            </p>
          </Card>

          <Card elevation="low" padding={5}>
            <Heading level={2} className="mb-2">
              다른 지역의 {situation.chip}
            </Heading>
            <div className="flex flex-wrap gap-1.5">
              {otherRegions.map((r) => (
                <Button
                  key={r.sido}
                  href={summaryHref(r.sido, situation.key)}
                  label={`${r.sido} ${r.count}`}
                  variant="secondary"
                  className="shrink-0"
                />
              ))}
            </div>
            <p className="mt-3 text-[13.5px] text-[var(--text-muted)]">
              <Link href="/summary" className="font-semibold text-[var(--accent-dark)] underline underline-offset-2">
                지역별 총정리 전체 보기 →
              </Link>
            </p>
          </Card>
        </section>

        {/* 계산기·비교·가이드 */}
        {(situation.calculators.length > 0 || situation.compares.length > 0 || situation.guides.length > 0) && (
          <section className="mb-10">
            <Heading level={2} className="mb-3">
              금액과 순서를 함께 확인하세요
            </Heading>
            <div className="flex flex-wrap gap-2">
              {situation.calculators.map((c) => (
                <Button key={c.href} href={c.href} label={c.label} variant="secondary" className="shrink-0" />
              ))}
              {situation.compares.map((c) => (
                <Button key={c.href} href={c.href} label={c.label} variant="ghost" className="shrink-0" />
              ))}
              {situation.guides.map((g) => (
                <Button key={g.href} href={g.href} label={g.label} variant="ghost" className="shrink-0" />
              ))}
            </div>
          </section>
        )}

        {/* 자주 묻는 질문 — 구조화 데이터와 같은 문답 */}
        <section className="mb-10" aria-labelledby="summary-faq">
          <Heading level={2} id="summary-faq" className="mb-3">
            자주 묻는 질문
          </Heading>
          <div className="space-y-2">
            {situation.faqs.map((f) => (
              <details key={f.q} className="rounded-[var(--r-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
                <summary className="cursor-pointer text-[15px] font-semibold text-[var(--text)]">{f.q}</summary>
                <p className="mt-2 text-[14.5px] leading-[1.8] text-[var(--text-muted)]">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <div className="mt-8">
          <AlertCta topic={`${sido} ${situation.chip}`} />
        </div>
      </div>
    </div>
  );
}
