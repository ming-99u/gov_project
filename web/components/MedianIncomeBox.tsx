/**
 * "기준 중위소득 N% 이하" 를 원화로 — 공고문에 비율이 나올 때만 그린다.
 *
 * 중위소득 표는 Supabase curated_pages(kind='calc_rule', slug='welfare')에서 읽는다 —
 * 없거나 DB 오류면 lib/median-income.ts 기본값(2026년 고시). 1월 고시가 나오면 DB만 고쳐도 상세 페이지가 새 금액으로 바뀐다.
 */
import { Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow } from "@astryxdesign/core/Table";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import Link from "next/link";
import { loadCalcRule } from "@/lib/calc-config";
import { welfareBaseIncome, type WelfareRules } from "@/lib/calc-rules";
import { staleMedianAmounts } from "@/lib/median-threshold";

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/** 1~6인 가구 표 (월, 원 단위 버림) — DB 규칙의 표를 쓴다 */
function medianRowsFor(percents: number[], rules: WelfareRules) {
  return Array.from({ length: 6 }, (_, i) => {
    const base = welfareBaseIncome(rules, i + 1);
    return { household: i + 1, base, amounts: percents.map((p) => Math.floor((base * p) / 100)) };
  });
}

export default async function MedianIncomeBox({
  percents,
  color,
  texts = [],
}: {
  percents: number[];
  color: string;
  /** 공고 대상·요약 같은 평문 — 원문에 적힌 금액이 지금 고시와 다른지 보려고 받는다 */
  texts?: (string | null | undefined)[];
}) {
  if (!percents.length) return null;
  const rules = await loadCalcRule("welfare");
  const rows = medianRowsFor(percents, rules);
  // 원문에 적힌 금액이 옛 기준(예: 2024년)이면 표와 어긺나는 이유를 위에 적는다 — 숫자를 지우지 않고 설명한다
  const stale = staleMedianAmounts(texts, rows.map((r) => r.base));
  return (
    <section aria-labelledby="median-box"><Card elevation="low" padding={6}>
      <Heading level={2} id="median-box" className="mb-1">
        <span className="mr-2 inline-block h-4 w-0.5 rounded-full align-middle" style={{ backgroundColor: color }} />
        소득 기준, 원으로 보면
      </Heading>
      <p className="mb-3 text-[14px] leading-relaxed text-[var(--text-muted)]">
        공고의 &lsquo;기준 중위소득 {percents.map((p) => `${p}%`).join("·")}&rsquo;를 {rules.year}년 고시 금액으로 바꾼 월 소득 기준이에요.
      </p>
      {stale.length > 0 && (
        <p className="mb-3 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-[13px] leading-relaxed text-[var(--text-muted)]">
          공고 원문에는 {stale.map((s) => `‘중위소득 ${s.percent}%, ${won(s.amount)}’`).join("·")}처럼 적혀 있어요. 예전 연도 고시 기준이라 아래 표({rules.year}년) 금액과 다릅니다 — 신청 전에 담당 기관에 확인하세요.
        </p>
      )}
      <div className="overflow-x-auto">
        {/* 휴대폰: 가구원마다 카드로 — 비율이 3개 이상이면 390px에서 오른쪽 열이 잘렸다 */}
        <ul className="space-y-2 sm:hidden">
          {rows.map((r) => (
            <li key={r.household}><Card variant="muted" padding={3}>
              <p className="text-[14px] font-bold text-[var(--text)]">{r.household}인</p>
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
                {r.amounts.map((a, i) => (
                  <div key={i} className="min-w-0">
                    <dt className="text-[12px] leading-tight text-[var(--text-subtle)]">{percents[i]}% 이하</dt>
                    <dd className="mt-0.5 text-[13.5px] font-semibold tabular-nums" style={{ color: i === 0 ? color : "var(--text)" }}>
                      {won(a)}
                    </dd>
                  </div>
                ))}
              </dl>
            </Card></li>
          ))}
        </ul>
        {/* 비율이 하나면 휴대폰 폭에 맞추고, 여러 개일 때만 가로 스크롤 */}
        <Table
          className="hidden w-full whitespace-nowrap text-right text-[14px] sm:table"
          style={{ minWidth: 60 + 110 * percents.length }}
        >
          <TableHeader>
            <TableRow className="text-[var(--text-subtle)]">
              <TableHeaderCell className="py-1.5 text-left font-semibold">가구원</TableHeaderCell>
              {percents.map((p) => (
                <TableHeaderCell key={p} className="py-1.5 font-semibold">{p}% 이하</TableHeaderCell>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.household} className="border-t border-[var(--border)]">
                <TableCell className="py-1.5 text-left text-[var(--text)]">{r.household}인</TableCell>
                {r.amounts.map((a, i) => (
                  <TableCell key={i} className="py-1.5 font-semibold" style={{ color: i === 0 ? color : undefined }}>{won(a)}</TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="mt-2 text-[13px] leading-relaxed text-[var(--text-subtle)]">
        출처: 보건복지부 {rules.year}년 기준 중위소득 고시. 실제 심사는 소득에 재산 환산액을 더한 &lsquo;소득인정액&rsquo;으로 하는 경우가 많아요.{" "}
        <Link href="/calculator/welfare" className="underline">내 소득은 몇 %인지 계산하기 →</Link>
      </p>
    </Card></section>
  );
}
