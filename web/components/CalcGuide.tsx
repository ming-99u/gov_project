/**
 * 계산기 아래 해설 — 서버에서 그려 검색엔진·AI 크롤러가 본문을 읽을 수 있게 한다.
 *
 * 순서: 광고 1 → 계산식 → 사례 3개 → (광고) → 달라진 점 → (표) → 자주 묻는 질문 → 함께 보면 좋은 지원사업 → 관련 링크·공식 사이트
 * (관련 사업 카드가 결과와 해설 사이에 800px 가까이 끼어 읽기 흐름을 끊던 것을 해설 뒤로 옮겼다.
 *  분류는 계산기 주제와 맞는 것만 — 맞는 게 없으면 섹션을 내지 않는다)
 * 내용은 lib/calc-guides.ts, 수치는 lib/calc-rules.ts.
 */
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow } from "@astryxdesign/core/Table";
import { Card } from "@astryxdesign/core/Card";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import AdGate from "./AdGate";
import ProgramCard from "./ProgramCard";
import { calcGuide } from "@/lib/calc-guides";
import { listProgramsByCategory } from "@/lib/db";
import { loadCalcVerifiedDates } from "@/lib/calc-config";
import { pickVerifiedAt } from "@/lib/calc-rules";
import { calcYearStatus } from "@/lib/calc-year-status";
import { isoDateTime } from "@/lib/schema-dates";
import { SITE_NAME, SITE_URL } from "@/lib/site";

async function relatedPrograms(categories: string[]) {
  const lists = await Promise.all(categories.map((c) => listProgramsByCategory(c, 3).catch(() => [])));
  const seen = new Set<string>();
  return lists.flat().filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true))).slice(0, 3);
}

export default async function CalcGuide({ slug }: { slug: string }) {
  const g = calcGuide(slug);
  const status = calcYearStatus(slug);
  const programs = await relatedPrograms(g.relatedCategories);
  // 법정 수치의 확인일은 DB(calc_rule.verified_at) — 오늘 다시 확인했으면 오늘 날짜가 나간다(2026-12-06)
  const verifiedAt = pickVerifiedAt((await loadCalcVerifiedDates())[slug], slug, g.checkedAt);
  const url = `${SITE_URL}/calculator/${slug}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        name: g.name,
        url,
        description: g.description,
        applicationCategory: "FinanceApplication",
        operatingSystem: "All",
        inLanguage: "ko-KR",
        offers: { "@type": "Offer", price: "0", priceCurrency: "KRW" },
        publisher: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
        dateModified: isoDateTime(verifiedAt),
      },
      {
        "@type": "FAQPage",
        mainEntity: g.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "홈", item: SITE_URL },
          { "@type": "ListItem", position: 2, name: "계산기", item: `${SITE_URL}/calculator` },
          { "@type": "ListItem", position: 3, name: g.name, item: url },
        ],
      },
    ],
  };

  return (
    <div className="mx-auto max-w-2xl px-4 pb-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      {/* 계산 직후 — 결과·상세 내역 표를 본 뒤 해설이 시작되기 전. 계산 버튼과는 결과 카드로 떨어져 있다 */}
      <AdGate surface="in-article" slot="calc-mid" className="ad-banner-wrap mb-8" />

      <article className="space-y-5 break-keep text-[15px] leading-[1.8] text-[var(--text-muted)]">
        <section><Card elevation="low" padding={5}>
          <Heading level={2} className="mb-3">{g.name}, 이렇게 봐요</Heading>
          <p>{g.lead}</p>
        </Card></section>

        {status && (status.confirmed.length > 0 || status.pending.length > 0) && (
          <section aria-labelledby="calc-year-status"><Card variant="muted" padding={5}>
            <Heading level={2} id="calc-year-status" className="mb-3">{status.year}년 기준, 이렇게 반영했어요</Heading>
            {status.confirmed.length > 0 && (
              <>
                <p className="text-[14px] font-semibold text-[var(--text)]">공식 발표로 확인한 값</p>
                <ul className="mt-1 space-y-1 text-[14px]">
                  {status.confirmed.map((c) => (
                    <li key={c.item}>• <span className="font-semibold text-[var(--text)]">{c.item}</span> {c.value} — {c.note}</li>
                  ))}
                </ul>
              </>
            )}
            {status.pending.length > 0 && (
              <>
                <p className={`${status.confirmed.length > 0 ? "mt-3 " : ""}text-[14px] font-semibold text-[var(--text)]`}>아직 발표 전이라 지난 해 값으로 계산하는 것</p>
                <ul className="mt-1 space-y-1 text-[14px]">
                  {status.pending.map((c) => (
                    <li key={c.item}>• <span className="font-semibold text-[var(--text)]">{c.item}</span> {c.value} — {c.note}</li>
                  ))}
                </ul>
              </>
            )}
          </Card></section>
        )}

        <section><Card elevation="low" padding={5}>
          <Heading level={2} className="mb-3">{g.formula.title}</Heading>
          <ol className="space-y-2">
            {g.formula.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </Card></section>

        <section><Card elevation="low" padding={5}>
          <Heading level={2} className="mb-3">계산 사례</Heading>
          <div className="space-y-3">
            {g.examples.map((e) => (
              <Card key={e.title} variant="muted" padding={4}>
                <Heading level={3}>{e.title}</Heading>
                <ul className="mt-1.5 space-y-0.5 text-[14px]">
                  {e.lines.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
                <p className="mt-2 text-[15px] font-bold text-[var(--accent-dark)]">{e.result}</p>
              </Card>
            ))}
          </div>
        </Card></section>

        {/* 사례를 읽고 변경점으로 넘어가는 지점 — 해설이 길어(2,500px+) 중간에 1개 */}
        <AdGate surface="in-article" slot="calc-guide" className="ad-banner-wrap" />

        <section><Card variant="blue" padding={5}>
          <Heading level={2} className="mb-3">{g.changes.title}</Heading>
          <div className="overflow-x-auto">
            <Table className="w-full text-[14px]">
              <TableHeader>
                <TableRow className="text-left text-[var(--text-muted)]">
                  <TableHeaderCell className="py-1.5 pr-3 font-semibold">항목</TableHeaderCell>
                  <TableHeaderCell className="py-1.5 pr-3 font-semibold">이전</TableHeaderCell>
                  <TableHeaderCell className="py-1.5 font-semibold">지금</TableHeaderCell>
                </TableRow>
              </TableHeader>
              <TableBody>
                {g.changes.rows.map((r) => (
                  <TableRow key={r.item} className="border-t border-[var(--accent-border)] align-top">
                    <TableCell className="py-1.5 pr-3 text-[var(--text)]">{r.item}</TableCell>
                    <TableCell className="py-1.5 pr-3">{r.prev}</TableCell>
                    <TableCell className="py-1.5 font-semibold text-[var(--accent-dark)]">{r.now}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {g.changes.note && <p className="mt-3 text-[14px]">{g.changes.note}</p>}
        </Card></section>

        {g.table && (
          <section><Card elevation="low" padding={5}>
            <Heading level={2} className="mb-3">{g.table.caption}</Heading>
            {/* 휴대폰: 행(가구원)마다 카드로 — 5~6열 표는 390px에서 오른쪽 열이 잘렸다 */}
            <ul className="space-y-2 sm:hidden">
              {g.table.rows.map((row) => (
                <li key={row[0]}>
                  <Card variant="muted" padding={3}>
                  <p className="text-[14px] font-bold text-[var(--text)]">{row[0]}</p>
                  <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
                    {row.slice(1).map((v, i) => (
                      <div key={i} className="min-w-0">
                        <dt className="text-[12px] leading-tight text-[var(--text-subtle)]">{g.table!.head[i + 1]}</dt>
                        <dd className="mt-0.5 text-[13.5px] font-semibold tabular-nums text-[var(--text)]">{v}</dd>
                      </div>
                    ))}
                  </dl>
                  </Card>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto sm:block">
              <Table className="w-full min-w-[520px] text-right text-[14px]">
                <TableHeader>
                  <TableRow className="text-[var(--text-muted)]">
                    {g.table.head.map((h, i) => (
                      <TableHeaderCell key={h} className={`py-1.5 font-semibold ${i === 0 ? "text-left" : ""}`}>{h}</TableHeaderCell>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {g.table.rows.map((row) => (
                    <TableRow key={row[0]} className="border-t border-[var(--border)]">
                      {row.map((c, i) => (
                        <TableCell key={i} className={`py-1.5 ${i === 0 ? "text-left text-[var(--text)]" : i === 1 ? "font-semibold text-[var(--text)]" : ""}`}>{c}</TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <p className="mt-2 text-[13px] text-[var(--text-subtle)]">{g.table.note ?? "출처: 보건복지부 고시 · 8인 이상은 1명마다 일정 금액을 더해요."}</p>
          </Card></section>
        )}

        <section><Card elevation="low" padding={5}>
          <Heading level={2} className="mb-3">자주 묻는 질문</Heading>
          <div className="divide-y divide-[var(--border)]">
            {g.faq.map((f) => (
              <Collapsible key={f.q} className="py-2.5" defaultIsOpen={false} trigger={<><span className="mr-1.5 text-[var(--accent)]">Q.</span>{f.q}</>}><p className="pb-3 text-[14.5px]">{f.a}</p></Collapsible>
            ))}
          </div>
        </Card></section>

        {programs.length > 0 && (
          <section aria-labelledby="calc-related"><Card elevation="low" padding={5}>
            <Heading level={2} id="calc-related" className="mb-3">함께 보면 좋은 지원사업</Heading>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {programs.map((p) => (
                <ProgramCard key={p.id} data={p} />
              ))}
            </div>
          </Card></section>
        )}

        <section><Card elevation="low" padding={5}>
          <Heading level={2} className="mb-3">이어서 보기</Heading>
          <div className="flex flex-wrap gap-2">
            {g.links.map((l) => (
              <Button key={l.href} href={l.href} label={`${l.label} →`} />
            ))}
          </div>
          <p className="mt-4 text-[14px]">
            정확한 금액과 자격은 공식 사이트에서 확인해 주세요:{" "}
            <a href={g.official.href} target="_blank" rel="noopener noreferrer" className="py-3 font-semibold text-[var(--accent-dark)] underline underline-offset-2">
              {g.official.label}
            </a>
          </p>
          <p className="mt-1 text-[13px] text-[var(--text-subtle)]">법정 기준 최종 확인일 {verifiedAt} · 계산 결과는 참고용이에요.</p>
        </Card></section>
      </article>
    </div>
  );
}
