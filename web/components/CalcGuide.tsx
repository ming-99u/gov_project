/**
 * 계산기 아래 해설 — 서버에서 그려 검색엔진·AI 크롤러가 본문을 읽을 수 있게 한다.
 *
 * 순서: 광고 1 → 계산식 → 사례 3개 → (광고) → 달라진 점 → (표) → 자주 묻는 질문 → 함께 보면 좋은 지원사업 → 관련 링크·공식 사이트
 * (관련 사업 카드가 결과와 해설 사이에 800px 가까이 끼어 읽기 흐름을 끊던 것을 해설 뒤로 옮겼다.
 *  분류는 계산기 주제와 맞는 것만 — 맞는 게 없으면 섹션을 내지 않는다)
 * 내용은 lib/calc-guides.ts, 수치는 lib/calc-rules.ts.
 */
import Link from "next/link";
import AdGate from "./AdGate";
import ProgramCard from "./ProgramCard";
import { calcGuide } from "@/lib/calc-guides";
import { listProgramsByCategory } from "@/lib/db";
import { RULES_CHECKED_AT } from "@/lib/calc-rules";
import { SITE_NAME, SITE_URL } from "@/lib/site";

async function relatedPrograms(categories: string[]) {
  const lists = await Promise.all(categories.map((c) => listProgramsByCategory(c, 3).catch(() => [])));
  const seen = new Set<string>();
  return lists.flat().filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true))).slice(0, 3);
}

export default async function CalcGuide({ slug }: { slug: string }) {
  const g = calcGuide(slug);
  const programs = await relatedPrograms(g.relatedCategories);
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
        dateModified: g.checkedAt ?? RULES_CHECKED_AT,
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

  const card = "rounded-[var(--r-lg)] border border-[var(--border)] bg-white p-5 shadow-xs";
  const h2 = "mb-3 text-base font-bold text-[var(--text)]";

  return (
    <div className="mx-auto max-w-2xl px-4 pb-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      {/* 계산 직후 — 결과·상세 내역 표를 본 뒤 해설이 시작되기 전. 계산 버튼과는 결과 카드로 떨어져 있다 */}
      <AdGate surface="in-article" slot="calc-mid" className="ad-banner-wrap mb-8" />

      <article className="space-y-5 break-keep text-[15px] leading-[1.8] text-[var(--text-muted)]">
        <section className={card}>
          <h2 className={h2}>{g.name}, 이렇게 봐요</h2>
          <p>{g.lead}</p>
        </section>

        <section className={card}>
          <h2 className={h2}>{g.formula.title}</h2>
          <ol className="space-y-2">
            {g.formula.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </section>

        <section className={card}>
          <h2 className={h2}>계산 사례</h2>
          <div className="space-y-3">
            {g.examples.map((e) => (
              <div key={e.title} className="rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
                <h3 className="text-[14.5px] font-semibold text-[var(--text)]">{e.title}</h3>
                <ul className="mt-1.5 space-y-0.5 text-[14px]">
                  {e.lines.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
                <p className="mt-2 text-[15px] font-bold text-[var(--accent-dark)]">{e.result}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 사례를 읽고 변경점으로 넘어가는 지점 — 해설이 길어(2,500px+) 중간에 1개 */}
        <AdGate surface="in-article" slot="calc-guide" className="ad-banner-wrap" />

        <section className="rounded-[var(--r-lg)] border border-[var(--accent-border)] bg-[var(--accent-soft)] p-5">
          <h2 className={h2}>{g.changes.title}</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead>
                <tr className="text-left text-[var(--text-muted)]">
                  <th className="py-1.5 pr-3 font-semibold">항목</th>
                  <th className="py-1.5 pr-3 font-semibold">이전</th>
                  <th className="py-1.5 font-semibold">지금</th>
                </tr>
              </thead>
              <tbody>
                {g.changes.rows.map((r) => (
                  <tr key={r.item} className="border-t border-[var(--accent-border)] align-top">
                    <td className="py-1.5 pr-3 text-[var(--text)]">{r.item}</td>
                    <td className="py-1.5 pr-3">{r.prev}</td>
                    <td className="py-1.5 font-semibold text-[var(--accent-dark)]">{r.now}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {g.changes.note && <p className="mt-3 text-[14px]">{g.changes.note}</p>}
        </section>

        {g.table && (
          <section className={card}>
            <h2 className={h2}>{g.table.caption}</h2>
            {/* 휴대폰: 행(가구원)마다 카드로 — 5~6열 표는 390px에서 오른쪽 열이 잘렸다 */}
            <ul className="space-y-2 sm:hidden">
              {g.table.rows.map((row) => (
                <li key={row[0]} className="rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
                  <p className="text-[14px] font-bold text-[var(--text)]">{row[0]}</p>
                  <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
                    {row.slice(1).map((v, i) => (
                      <div key={i} className="min-w-0">
                        <dt className="text-[12px] leading-tight text-[var(--text-subtle)]">{g.table!.head[i + 1]}</dt>
                        <dd className="mt-0.5 text-[13.5px] font-semibold tabular-nums text-[var(--text)]">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[520px] text-right text-[14px]">
                <thead>
                  <tr className="text-[var(--text-muted)]">
                    {g.table.head.map((h, i) => (
                      <th key={h} className={`py-1.5 font-semibold ${i === 0 ? "text-left" : ""}`}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {g.table.rows.map((row) => (
                    <tr key={row[0]} className="border-t border-[var(--border)]">
                      {row.map((c, i) => (
                        <td key={i} className={`py-1.5 ${i === 0 ? "text-left text-[var(--text)]" : i === 1 ? "font-semibold text-[var(--text)]" : ""}`}>{c}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[13px] text-[var(--text-subtle)]">{g.table.note ?? "출처: 보건복지부 고시 · 8인 이상은 1명마다 일정 금액을 더해요."}</p>
          </section>
        )}

        <section className={card}>
          <h2 className={h2}>자주 묻는 질문</h2>
          <div className="divide-y divide-[var(--border)]">
            {g.faq.map((f) => (
              <details key={f.q} className="group">
                <summary className="flex min-h-[44px] cursor-pointer list-none items-center py-2.5 font-semibold text-[var(--text)] marker:hidden">
                  <span className="mr-1.5 text-[var(--accent)]">Q.</span>
                  {f.q}
                </summary>
                <p className="pb-3 text-[14.5px]">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {programs.length > 0 && (
          <section className={card} aria-labelledby="calc-related">
            <h2 id="calc-related" className={h2}>함께 보면 좋은 지원사업</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {programs.map((p) => (
                <ProgramCard key={p.id} data={p} />
              ))}
            </div>
          </section>
        )}

        <section className={card}>
          <h2 className={h2}>이어서 보기</h2>
          <div className="flex flex-wrap gap-2">
            {g.links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="rounded-full border border-[var(--border)] bg-white inline-flex min-h-[44px] items-center px-3.5 text-[14px] text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text)]"
              >
                {l.label} →
              </Link>
            ))}
          </div>
          <p className="mt-4 text-[14px]">
            정확한 금액과 자격은 공식 사이트에서 확인해 주세요:{" "}
            <a href={g.official.href} target="_blank" rel="noopener noreferrer" className="py-3 font-semibold text-[var(--accent-dark)] underline underline-offset-2">
              {g.official.label}
            </a>
          </p>
          <p className="mt-1 text-[13px] text-[var(--text-subtle)]">법정 기준 최종 확인일 {g.checkedAt ?? RULES_CHECKED_AT} · 계산 결과는 참고용이에요.</p>
        </section>
      </article>
    </div>
  );
}
