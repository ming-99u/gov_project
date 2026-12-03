import { Breadcrumbs, BreadcrumbItem } from "@astryxdesign/core/Breadcrumbs";
import { Heading } from "@astryxdesign/core/Heading";
import { Card } from "@astryxdesign/core/Card";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow } from "@astryxdesign/core/Table";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import AdGate from "@/components/AdGate";
import { REGIONAL_HUBS, regionalHub } from "@/lib/compare-hubs";
import { listRegionalPrograms } from "@/lib/curated-programs";
import { SITE_NAME, SITE_URL } from "@/lib/site";

// 지역별 비교 허브 — 같은 제도를 지역마다 모아 한 표로 본다 (/compare/regional/<hub>).
// 2026-12-03 정적 캐시 원칙 그대로: 배포 때 만든 HTML 을 쓰고, 표는 배포 때 DB 에서 한 번 읽는다.
// 경위·되돌리는 법: docs/isr-cache.md
export const revalidate = false;
export const dynamicParams = true;

export function generateStaticParams() {
  return REGIONAL_HUBS.map((h) => ({ hub: h.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ hub: string }> }): Promise<Metadata> {
  const { hub } = await params;
  const h = regionalHub(hub);
  if (!h) return {};
  const url = `${SITE_URL}/compare/regional/${h.slug}`;
  return {
    title: h.title,
    description: h.description,
    keywords: [h.title, ...h.keywords, `${h.keywords[0]} 지역별`, `${h.keywords[0]} 금액`],
    alternates: { canonical: url },
    openGraph: { title: h.title, description: h.description, type: "article", url, siteName: SITE_NAME, locale: "ko_KR" },
  };
}

export default async function RegionalHubPage({ params }: { params: Promise<{ hub: string }> }) {
  const { hub } = await params;
  const h = regionalHub(hub);
  if (!h) notFound();

  // 표는 배포 때 DB 에서 읽는다 — 실패(빌드 전·DB 오류)하면 안내만 두고 화면은 뜬다
  const rows = await listRegionalPrograms(h.keywords).catch(() => []);
  const url = `${SITE_URL}/compare/regional/${h.slug}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        headline: h.title,
        description: h.description,
        url,
        inLanguage: "ko-KR",
        publisher: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "홈", item: SITE_URL },
          { "@type": "ListItem", position: 2, name: "제도 비교", item: `${SITE_URL}/compare` },
          { "@type": "ListItem", position: 3, name: h.title, item: url },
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
            <BreadcrumbItem isCurrent>{h.title}</BreadcrumbItem>
          </Breadcrumbs>
        </div>

        <header className="mb-5">
          <span className="mb-2 inline-flex items-center gap-1.5 text-[13px] font-bold" style={{ color: h.color }}>
            <span className="h-[3px] w-5 rounded-full" style={{ background: h.color }} aria-hidden="true" />
            지역별 비교
          </span>
          <Heading level={1}>{h.title}</Heading>
          <p className="mt-2 text-[15px] leading-[1.8] text-[var(--text-muted)]">{h.description}</p>
        </header>

        <section className="mb-4 rounded-[var(--r-lg)] border p-5" style={{ borderColor: `${h.color}40`, background: `${h.color}0d` }}>
          <Heading level={2} className="mb-2" style={{ color: h.color }}>
            이 표로 답하는 질문
          </Heading>
          <p className="text-[15px] font-medium leading-[1.8] text-[var(--text)]">{h.question}</p>
          <p className="mt-1 text-[13.5px] leading-[1.7] text-[var(--text-muted)]">
            지자체 조례가 달라서 같은 이름의 제도도 대상·금액·신청처가 다를 수 있어요. 신청 전에 우리 지역 공고 원문을 확인하세요.
          </p>
        </section>

        <section>
          <Card elevation="low" padding={5}>
            <div className="mb-3 flex items-center justify-between gap-2">
              <Heading level={2}>지역별 {h.amountLabel}</Heading>
              <span className="text-[13px] text-[var(--text-subtle)]">{rows.length}곳</span>
            </div>
            {rows.length === 0 ? (
              <p className="text-[14.5px] leading-relaxed text-[var(--text-muted)]">
                지금 표에 담긴 공고가 없어요. 수집된 글이 생기면 다음 배포부터 여기에 자동으로 모입니다.{" "}
                <Link href={`/?q=${encodeURIComponent(h.keywords[0])}&all=1`} className="font-semibold text-[var(--accent-dark)] underline underline-offset-2">
                  {h.keywords[0]} 검색하기 →
                </Link>
              </p>
            ) : (
              <>
                {/* 휴대폰: 지역마다 카드 (표는 390px에서 금액 열이 화면 밖으로 나갔다) */}
                <ul className="space-y-2 sm:hidden">
                  {rows.map((p) => (
                    <li key={p.id}>
                      <Link href={p.href} className="block rounded-xl border border-[var(--border)] p-3.5 hover:border-[var(--border-strong)]">
                        <div className="flex items-center gap-2">
                          <Badge variant="neutral" label={p.region} />
                          <Badge variant={p.days !== null && p.days <= 7 ? "error" : "neutral"} label={p.deadlineBadge} />
                        </div>
                        <p className="mt-1.5 text-[14.5px] font-semibold leading-snug text-[var(--text)]">{p.name}</p>
                        {p.amount && <p className="mt-1 text-[13.5px] leading-relaxed" style={{ color: h.color }}>{p.amount}</p>}
                      </Link>
                    </li>
                  ))}
                </ul>
                <div className="hidden overflow-x-auto sm:block">
                  <Table className="w-full min-w-[520px] text-[14px]">
                    <TableHeader>
                      <TableRow className="text-left text-[var(--text-muted)]">
                        <TableHeaderCell className="w-[20%] py-2 pr-3 font-semibold">지역</TableHeaderCell>
                        <TableHeaderCell className="py-2 pr-3 font-semibold">사업명</TableHeaderCell>
                        <TableHeaderCell className="w-[28%] py-2 pr-3 font-semibold">{h.amountLabel}</TableHeaderCell>
                        <TableHeaderCell className="w-[14%] py-2 font-semibold">마감</TableHeaderCell>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((p) => (
                        <TableRow key={p.id} className="border-t border-[var(--border)] align-top">
                          <TableCell className="py-2 pr-3 font-semibold text-[var(--text-muted)]">{p.region}</TableCell>
                          <TableCell className="py-2 pr-3 text-[var(--text)]">
                            <Link href={p.href} className="font-semibold hover:text-[var(--accent-dark)] hover:underline underline-offset-2">
                              {p.name}
                            </Link>
                          </TableCell>
                          <TableCell className="py-2 pr-3" style={{ color: h.color }}>{p.amount || "공고 확인"}</TableCell>
                          <TableCell className="py-2 text-[var(--text-muted)]">{p.deadlineBadge}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </Card>
        </section>

        <AdGate surface="in-article" slot="post-mid" className="ad-banner-wrap my-6" />

        <section className="mt-4">
          <Card elevation="low" padding={5}>
            <Heading level={2} className="mb-2">우리 지역 조건으로 더 받을 수 있는지</Heading>
            <p className="mb-3 text-[14.5px] leading-relaxed text-[var(--text-muted)]">
              가구원 수와 소득을 넣으면 기준 중위소득 %와 받을 수 있는 지원을 한 번에 볼 수 있어요.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button href="/calculator/welfare" label="복지 자격 진단 →" />
              <Button href="/open" label="지금 신청 가능한 지원 보기 →" />
              <Button href="/compare" label="다른 제도 비교 →" />
            </div>
          </Card>
        </section>

        <p className="mt-6 text-[13px] leading-relaxed text-[var(--text-subtle)]">
          표의 금액은 각 공고 원문에 적힌 내용을 그대로 옮겼어요. 실제 지급액과 대상은 지자체 심사·조례로 정해지니 신청 전에 원문을 확인해 주세요.
        </p>
      </div>
    </div>
  );
}
