import { Collapsible } from "@astryxdesign/core/Collapsible";
import { Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow } from "@astryxdesign/core/Table";
import { Breadcrumbs, BreadcrumbItem } from "@astryxdesign/core/Breadcrumbs";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Button } from "@astryxdesign/core/Button";
import { Badge } from "@astryxdesign/core/Badge";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import AdGate from "@/components/AdGate";
import { COMPARES, loadCompare, loadCompareSlugs } from "@/lib/compares";
import { compareCategoryTags, compareMatchKeywords, listCuratedPrograms } from "@/lib/curated-programs";
import CuratedProgramList from "@/components/CuratedProgramList";
import { isoDateTime } from "@/lib/schema-dates";
import { SITE_NAME, SITE_URL } from "@/lib/site";

// 본문은 Supabase curated_pages 에서 읽는다 — DB 수정은 **다음 배포부터** 반영된다.
// 2026-12-03: 시간 갱신(ISR)을 끄고 배포 때 만든 HTML 을 그대로 쓴다.
// 5분·30분 갱신이던 때 이 화면이 간헐 500 이었다 — 캐시가 지난 뒤의 재생성이 Workers 무료 CPU
// 10ms 를 넘겨 죽으면 Next 의 요청 간 중복제거 프로미스가 끝나지 않은 채 남고, 다음 요청이
// 그걸 기다리다 500("This promise was created by a request that has since ended")이 됐다.
// 내용 갱신은 매일 06:10 수집 뒤 재배포로 하고, 목록·후기는 화면이 /api 로 받아 덮는다.
// 경위·되돌리는 법: docs/isr-cache.md
export const revalidate = false;
export const dynamicParams = true;

export async function generateStaticParams() {
  const slugs = await loadCompareSlugs().catch(() => COMPARES.map((c) => c.slug));
  return slugs.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const c = await loadCompare(slug);
  if (!c) return {};
  const url = `${SITE_URL}/compare/${c.slug}`;
  return {
    title: c.title,
    description: c.description,
    alternates: { canonical: url },
    openGraph: {
      images: [{ url: `${SITE_URL}/og-default.png`, width: 1200, height: 630 }],
      title: c.title,
      description: c.description,
      type: "article",
      url,
      siteName: SITE_NAME,
      locale: "ko_KR",
    },
  };
}

export default async function CompareDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = await loadCompare(slug);
  if (!c) notFound();

  // 두 제도에 실제로 걸리는 지원사업 — programs 를 그때그때 읽는다 (마감·모집 상태가 수집 결과를 따라감)
  // 낱말(전세·버팀목·보증금…)을 먼저 걸어 분야만으로는 안 잡히는 사업까지 붙인다
  const related = await listCuratedPrograms({
    slugs: c.programSlugs ?? [],
    keywords: compareMatchKeywords(c.slug),
    categories: c.categoryTags?.length ? c.categoryTags : compareCategoryTags(c),
    limit: 5,
  });

  const url = `${SITE_URL}/compare/${c.slug}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        headline: c.title,
        description: c.description,
        url,
        inLanguage: "ko-KR",
        dateModified: isoDateTime(c.updatedAt),
        publisher: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
      },
      {
        "@type": "FAQPage",
        mainEntity: c.faqs.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "홈", item: SITE_URL },
          { "@type": "ListItem", position: 2, name: "제도 비교", item: `${SITE_URL}/compare` },
          { "@type": "ListItem", position: 3, name: c.title, item: url },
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
<BreadcrumbItem href="/compare">제도 비교</BreadcrumbItem>
<BreadcrumbItem isCurrent>{c.title}</BreadcrumbItem>
        </Breadcrumbs>
        </div>

        <header className="mb-5">
          <span className="mb-2 inline-flex items-center gap-1.5 text-[13px] font-bold" style={{ color: c.color }}>
            <span className="h-[3px] w-5 rounded-full" style={{ background: c.color }} aria-hidden="true" />
            {c.short}
          </span>
          <Heading level={1}>{c.title}</Heading>
          <p className="mt-2 text-[15px] leading-[1.8] text-[var(--text-muted)]">{c.intro}</p>
        </header>

        {/* 결론 먼저 */}
        <section className="mb-4 rounded-[var(--r-lg)] border p-5" style={{ borderColor: `${c.color}40`, background: `${c.color}0d` }}>
          <Heading level={2} className="mb-2" style={{ color: c.color }}>한 줄 결론</Heading>
          <p className="text-[15px] font-medium leading-[1.8] text-[var(--text)]">{c.verdict}</p>
        </section>

        {/* 두 제도 요약 */}
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[c.a, c.b].map((x, i) => (
            <Card key={x.name} elevation="low" padding={5}>
              <p className="mb-1 text-[13px] font-semibold text-[var(--text-subtle)]">{i === 0 ? "A" : "B"}</p>
              <Heading level={2} className="mb-1.5">{x.name}</Heading>
              <p className="text-[14.5px] leading-[1.75] text-[var(--text-muted)]">{x.summary}</p>
            </Card>
          ))}
        </div>

        {/* 비교표 — 휴대폰은 항목별 카드(560px 표는 390px에서 B열이 통째로 화면 밖이었다), sm 이상은 표 */}
        <section><Card elevation="low" padding={5}>
          <Heading level={2} className="mb-3">조건·금액 비교</Heading>
          <dl className="sm:hidden">
            {c.table.rows.map(([item, av, bv]) => (
              <div key={item} className="border-t border-[var(--border)] py-3 first:border-t-0 first:pt-0">
                <dt className="text-[13px] font-semibold text-[var(--text-muted)]">{item}</dt>
                <dd className="mt-1 flex gap-2 text-[14px] leading-[1.65] text-[var(--text)]">
                  <span className="shrink-0"><Badge variant="neutral" label="A" /></span>
                  <span className="min-w-0">{av}</span>
                </dd>
                <dd className="mt-1 flex gap-2 text-[14px] leading-[1.65] text-[var(--text)]">
                  <span className="shrink-0"><Badge variant="neutral" label="B" /></span>
                  <span className="min-w-0">{bv}</span>
                </dd>
              </div>
            ))}
          </dl>
          <div className="hidden overflow-x-auto sm:block">
            <Table className="w-full min-w-[560px] text-[14px]">
              <TableHeader>
                <TableRow className="text-left text-[var(--text-muted)]">
                  <TableHeaderCell className="w-[22%] py-2 pr-3 font-semibold">항목</TableHeaderCell>
                  <TableHeaderCell className="py-2 pr-3 font-semibold text-[var(--text)]">{c.a.name}</TableHeaderCell>
                  <TableHeaderCell className="py-2 font-semibold text-[var(--text)]">{c.b.name}</TableHeaderCell>
                </TableRow>
              </TableHeader>
              <TableBody>
                {c.table.rows.map(([item, av, bv]) => (
                  <TableRow key={item} className="border-t border-[var(--border)] align-top">
                    <TableCell className="py-2 pr-3 font-semibold text-[var(--text-muted)]">{item}</TableCell>
                    <TableCell className="py-2 pr-3 text-[var(--text)]">{av}</TableCell>
                    <TableCell className="py-2 text-[var(--text)]">{bv}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card></section>

        {/* 중복 수혜 */}
        <section className="mt-4"><Card elevation="low" padding={5}>
          <Heading level={2} className="mb-3">{c.overlap.title}</Heading>
          <ul className="space-y-2.5">
            {c.overlap.points.map((p) => (
              <li key={p} className="flex gap-2.5 text-[15px] leading-[1.75] text-[var(--text-muted)]">
                <span className="mt-[9px] h-1 w-1 shrink-0 rounded-full" style={{ background: c.color }} aria-hidden="true" />
                <span>{p}</span>
              </li>
            ))}
          </ul>
        </Card></section>

        {/* 본문 중간 광고 — 비교표와 중복 수혜를 읽은 지점. 위 첫 화면·아래 링크 버튼과 떨어져 있다 */}
        <AdGate surface="in-article" slot="post-mid" className="ad-banner-wrap my-6" />

        {/* 상황별 선택 */}
        <section><Card elevation="low" padding={5}>
          <Heading level={2} className="mb-3">내 상황에서는</Heading>
          <ul className="divide-y divide-[var(--border)]">
            {c.choose.map((ch) => (
              <li key={ch.when} className="py-3">
                <p className="text-[14.5px] font-semibold text-[var(--text)]">{ch.when}</p>
                <p className="mt-0.5 text-[14.5px] leading-[1.75]" style={{ color: c.color }}>{ch.pick}</p>
              </li>
            ))}
          </ul>
        </Card></section>

        {/* 계산기 */}
        <section className="mt-4"><Card elevation="low" padding={5}>
          <Heading level={2} className="mb-3">내 조건으로 계산해 보기</Heading>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {c.calculators.map((x) => (
              <Button key={x.href} href={x.href} label={`${x.label} →`} width="100%" />
            ))}
          </div>
          {c.guides.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {c.guides.map((x) => (
                <Button key={x.href} href={x.href} label={`${x.label} →`} />
              ))}
            </div>
          )}
        </Card></section>

        {/* 지금 신청할 수 있는 연결 사업 — programs 를 그때그때 읽는다 */}
        {related.length > 0 && (
          <section className="mt-4"><Card elevation="low" padding={5}>
            <Heading level={2} className="mb-3">두 제도에 걸리는 지원사업</Heading>
            <p className="mb-1 text-[13px] text-[var(--text-subtle)]">
              매일 수집한 지원사업 중 관련된 것만 골랐어요. 마감일은 수집 결과를 따릅니다.
            </p>
            <CuratedProgramList items={related} />
          </Card></section>
        )}

        {/* FAQ */}
        <section className="mt-4"><Card elevation="low" padding={5}>
          <Heading level={2} className="mb-3">자주 묻는 질문</Heading>
          <div className="divide-y divide-[var(--border)]">
            {c.faqs.map((f) => (
              <Collapsible key={f.q} className="py-2.5" defaultIsOpen={false} trigger={<><span className="mr-1.5 text-[var(--accent)]">Q.</span>{f.q}</>}><p className="pb-3 text-[14.5px] leading-[1.8] text-[var(--text-muted)]">{f.a}</p></Collapsible>
            ))}
          </div>
        </Card></section>

        <p className="mt-6 text-[14px] leading-[1.8] text-[var(--text-muted)]">
          조건과 금액은 해마다 바뀌어요. 신청 전에 공식 사이트에서 확인해 주세요:{" "}
          <a href={c.official.href} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--accent-dark)] underline underline-offset-2">
            {c.official.label}
          </a>
          <span className="mt-1 block text-[13px] text-[var(--text-subtle)]">내용 확인일 {c.updatedAt} · 이 비교는 참고용이고, 실제 자격과 금액은 기관 심사로 정해져요.</span>
        </p>

        <div className="mt-6 flex flex-wrap gap-2">
          <Button href="/compare" label="다른 비교 보기 →" />
          <Button href="/me" label="내 조건으로 맞춤 지원 보기 →" />
        </div>
      </div>
    </div>
  );
}
