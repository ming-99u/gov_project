import { Collapsible } from "@astryxdesign/core/Collapsible";
import { Breadcrumbs, BreadcrumbItem } from "@astryxdesign/core/Breadcrumbs";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Button } from "@astryxdesign/core/Button";
import { Badge } from "@astryxdesign/core/Badge";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import AdGate from "@/components/AdGate";
import CuratedProgramList from "@/components/CuratedProgramList";
import { GUIDES, loadGuide, loadGuideSlugs } from "@/lib/guides";
import { guideCategoryTags, guideMatchKeywords, listCuratedPrograms } from "@/lib/curated-programs";
import { isoDateTime } from "@/lib/schema-dates";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { GUIDE_SITUATION, situationByKey, summaryHref } from "@/lib/summary-hubs";
import { SIDO_LIST } from "@/lib/regions";
import { countProgramsByRegionCategory } from "@/lib/db";

// 본문은 Supabase curated_pages 에서 읽는다 — DB 수정은 **다음 배포부터** 반영된다.
// DB 가 없으면(빌드·마이그레이션 전) 정적 GUIDES 로 그대로 뜬다.
// 2026-12-03: 시간 갱신(ISR)을 끄고 배포 때 만든 HTML 을 그대로 쓴다.
// 5분·30분 갱신이던 때 이 화면이 간헐 500 이었다 — 캐시가 지난 뒤의 재생성이 Workers 무료 CPU
// 10ms 를 넘겨 죽으면 Next 의 요청 간 중복제거 프로미스가 끝나지 않은 채 남고, 다음 요청이
// 그걸 기다리다 500("This promise was created by a request that has since ended")이 됐다.
// 내용 갱신은 매일 06:10 수집 뒤 재배포로 하고, 목록·후기는 화면이 /api 로 받아 덮는다.
// 경위·되돌리는 법: docs/isr-cache.md
export const revalidate = false;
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
    alternates: { canonical: url },
    openGraph: {
      images: [{ url: `${SITE_URL}/og-default.png`, width: 1200, height: 630 }],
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
  // 이 상황을 지역별로 보는 길 (2026-12-17) — 가이드는 순서를, 지역 총정리는 "우리 지역에서는 무엇을"을 맡는다
  const situation = situationByKey(GUIDE_SITUATION[g.slug] ?? "") ?? null;
  const regionCounts = situation
    ? await countProgramsByRegionCategory().catch(() => ({} as Record<string, Record<string, number>>))
    : {};
  const regionLinks = situation
    ? SIDO_LIST.map((sido) => ({ sido, count: regionCounts[sido]?.[situation.category] ?? 0 }))
        .filter((r) => r.count > 0)
        .sort((a, b) => b.count - a.count)
        .slice(0, 8)
    : [];
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        headline: g.title,
        description: g.description,
        url,
        inLanguage: "ko-KR",
        dateModified: isoDateTime(g.updatedAt),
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


  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="mx-auto max-w-3xl px-4 py-10">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

        <div className="mb-4">
          <Breadcrumbs label="위치" separator="›" variant="supporting">
          <BreadcrumbItem href="/">홈</BreadcrumbItem>
<BreadcrumbItem href="/guide">상황별 가이드</BreadcrumbItem>
<BreadcrumbItem isCurrent>{g.title}</BreadcrumbItem>
        </Breadcrumbs>
        </div>

        <header className="mb-6">
          <span className="mb-2 inline-flex items-center gap-1.5 text-[13px] font-bold" style={{ color: g.color }}>
            <span className="h-[3px] w-5 rounded-full" style={{ background: g.color }} aria-hidden="true" />
            {g.steps.length}단계 체크리스트
          </span>
          <Heading level={1}>{g.title}</Heading>
          <p className="mt-2 text-[15px] leading-[1.8] text-[var(--text-muted)]">{g.intro}</p>
          <ul className="mt-3 flex flex-wrap gap-1.5">
            {g.who.map((w) => (
              <li key={w}><Badge variant="neutral" label={w} /></li>
            ))}
          </ul>
        </header>

        {/* 준비서류 — 먼저 훑고 시작할 수 있게 */}
        <section className="mb-4"><Card variant="blue" padding={5}>
          <Heading level={2} className="mb-2">미리 챙겨 두면 좋은 서류</Heading>
          <ul className="space-y-1 text-[14px] text-[var(--text)]">
            {g.documents.map((d) => (
              <li key={d} className="flex gap-2">
                <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-[var(--accent)]" aria-hidden="true" />
                {d}
              </li>
            ))}
          </ul>
        </Card></section>

        {/* 단계 */}
        <div className="space-y-4">
          {g.steps.map((s, i) => (
            <section key={s.phase}><Card elevation="low" padding={5}>
              <div className="mb-3 flex items-start gap-3">
                <span
                  className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold text-white"
                  style={{ background: g.color }}
                  aria-hidden="true"
                >
                  {i + 1}
                </span>
                <Heading level={2}>{s.phase}</Heading>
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
            </Card></section>
          ))}
        </div>

        {/* 본문 중간 광고 — 단계를 다 읽은 뒤. 위쪽 첫 화면과 외부 링크 버튼에서는 떨어져 있다 */}
        <AdGate surface="in-article" slot="post-mid" className="ad-banner-wrap my-6" />

        {/* 관련 계산기 */}
        <section><Card elevation="low" padding={5}>
          <Heading level={2} className="mb-3">이 상황에서 바로 계산해 보세요</Heading>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {g.calculators.map((c) => (
              <Button key={c.href} href={c.href} label={`${c.label} →`} width="100%" />
            ))}
          </div>
          {g.compares.length > 0 && (
            <>
              <Heading level={3} className="mb-2 mt-4">헷갈리는 제도는 비교로</Heading>
              <div className="flex flex-wrap gap-2">
                {g.compares.map((c) => (
                  <Button key={c.href} href={c.href} label={`${c.label} →`} />
                ))}
              </div>
            </>
          )}
        </Card></section>

        {/* 지금 신청할 수 있는 연결 사업 — programs 를 그때그때 읽는다 (마감·모집 상태가 수집 결과를 따라감) */}
        {related.length > 0 && (
          <section className="mt-4"><Card elevation="low" padding={5}>
            <Heading level={2} className="mb-3">지금 신청할 수 있는 지원사업</Heading>
            <p className="mb-1 text-[13px] text-[var(--text-subtle)]">
              매일 수집한 지원사업 중 이 상황에 맞는 것만 골랐어요. 마감일은 수집 결과를 따릅니다.
            </p>
            <CuratedProgramList items={related} />
          </Card></section>
        )}

        {/* 관련 지원사업 */}
        <section className="mt-4"><Card elevation="low" padding={5}>
          <Heading level={2} className="mb-3">관련 지원사업 모아 보기</Heading>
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
        </Card></section>

        {/* 지역별로 보기 — 이 상황을 시도별 총정리로 이어 준다 (2026-12-17) */}
        {situation && regionLinks.length > 0 && (
          <section className="mt-4"><Card elevation="low" padding={5}>
            <Heading level={2} className="mb-1">우리 지역에서는 얼마나 받을까요</Heading>
            <p className="mb-3 text-[13.5px] leading-relaxed text-[var(--text-subtle)]">
              이 상황의 지원을 지역별로 묶어 두었어요. 지자체 사업과 전국 제도를 함께 볼 수 있습니다.
            </p>
            <div className="flex flex-wrap gap-2">
              {regionLinks.map((r) => (
                <Button
                  key={r.sido}
                  href={summaryHref(r.sido, situation.key)}
                  label={`${r.sido} ${r.count}`}
                  variant="secondary"
                  className="shrink-0"
                />
              ))}
              <Button href="/summary" label="지역별 총정리 전체" variant="ghost" className="shrink-0" />
            </div>
          </Card></section>
        )}

        {/* FAQ */}
        <section className="mt-4"><Card elevation="low" padding={5}>
          <Heading level={2} className="mb-3">자주 묻는 질문</Heading>
          <div className="divide-y divide-[var(--border)]">
            {g.faqs.map((f) => (
              <Collapsible key={f.q} className="py-2.5" defaultIsOpen={false} trigger={<><span className="mr-1.5 text-[var(--accent)]">Q.</span>{f.q}</>}><p className="pb-3 text-[14.5px] leading-[1.8] text-[var(--text-muted)]">{f.a}</p></Collapsible>
            ))}
          </div>
        </Card></section>

        <p className="mt-6 text-[14px] leading-[1.8] text-[var(--text-muted)]">
          조건과 금액은 해마다 바뀌어요. 신청 전에 아래 공식 사이트에서 확인해 주세요:{" "}
          <a href={g.official.href} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--accent-dark)] underline underline-offset-2">
            {g.official.label}
          </a>
          <span className="mt-1 block text-[13px] text-[var(--text-subtle)]">내용 확인일 {g.updatedAt} · 이 가이드는 참고용이고, 실제 지원 여부는 기관 심사로 정해져요.</span>
        </p>

        <div className="mt-6 flex flex-wrap gap-2">
          <Button href="/guide" label="다른 상황 가이드 →" />
          <Button href="/compare" label="제도 비교 →" />
          <Button href="/me" label="내 조건으로 맞춤 지원 보기 →" />
        </div>
      </div>
    </div>
  );
}
