/**
 * 계산기 기준표 — 서버 컴포넌트가 그리는 정적 표 (app/calculator/<slug>/page.tsx 가 넘긴다).
 *
 * 자바스크립트를 실행하지 않는 검색엔진·AI 에이전트(ClaudeBot·GPTBot·PerplexityBot)도
 * 첫 HTML 에서 표를 그대로 읽고 인용할 수 있게 한다. 표 값은 lib/calc-lookup.ts 가 계산기와
 * 같은 규칙(lib/calc-rules.ts · DB calc_rule)으로 만든다.
 *
 * Astryx Table 대신 의미 있는 HTML 표(<table>·<caption>·<th scope>)를 쓴다 — 서버 컴포넌트에서
 * 가볍고, 크롤러가 표 구조를 그대로 이해한다.
 */
import { Heading } from "@astryxdesign/core/Heading";
import { Card } from "@astryxdesign/core/Card";
import type { CalcLookup as Lookup } from "@/lib/calc-lookup";

export default function CalcLookup({ lookup }: { lookup: Lookup | null }) {
  if (!lookup) return null;
  return (
    <section aria-labelledby="calc-lookup" className="mx-auto mt-2 max-w-2xl px-4 pb-10">
      <Card elevation="low" padding={5}>
        <Heading level={2} id="calc-lookup">
          {lookup.heading}
        </Heading>
        <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--text-muted)]">{lookup.intro}</p>

        {lookup.tables.map((table) => (
          <div key={table.title} className="mt-5">
            <h3 className="text-[15px] font-semibold text-[var(--text)]">{table.title}</h3>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13.5px]">
                <caption className="sr-only">{table.title}</caption>
                <thead>
                  <tr className="border-y border-[var(--border)] bg-[var(--surface-subtle)]">
                    {table.head.map((h) => (
                      <th key={h} scope="col" className="px-2.5 py-2 font-semibold text-[var(--text-muted)]">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.rows.map((row, i) => (
                    <tr key={`${table.title}-${i}`} className="border-b border-[var(--border)]">
                      {row.map((cell, j) => (
                        <td
                          key={`${table.title}-${i}-${j}`}
                          className={
                            j === 0
                              ? "px-2.5 py-2 font-medium text-[var(--text)]"
                              : "px-2.5 py-2 text-[var(--text-muted)]"
                          }
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {table.note && (
              <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--text-subtle)]">{table.note}</p>
            )}
          </div>
        ))}

        <p className="mt-4 text-[12px] leading-relaxed text-[var(--text-subtle)]">
          표의 값은 법정 기준이며, 실제 수급·적용 여부는 담당 기관의 심사와 개인 조건에 따라 달라집니다.
        </p>
      </Card>
    </section>
  );
}
