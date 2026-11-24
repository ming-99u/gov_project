/**
 * "기준 중위소득 N% 이하" 를 원화로 — 공고문에 비율이 나올 때만 그린다.
 */
import Link from "next/link";
import { MEDIAN_YEAR, medianTable } from "@/lib/median-threshold";

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

export default function MedianIncomeBox({ percents, color }: { percents: number[]; color: string }) {
  if (!percents.length) return null;
  const rows = medianTable(percents);
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-white p-6 shadow-xs" aria-labelledby="median-box">
      <h2 id="median-box" className="mb-1 flex items-center gap-2 text-base font-semibold text-[var(--text)]">
        <span className="inline-block h-4 w-0.5 rounded-full" style={{ backgroundColor: color }} />
        소득 기준, 원으로 보면
      </h2>
      <p className="mb-3 text-[14px] leading-relaxed text-[var(--text-muted)]">
        공고의 &lsquo;기준 중위소득 {percents.map((p) => `${p}%`).join("·")}&rsquo;를 {MEDIAN_YEAR}년 고시 금액으로 바꾼 월 소득 기준이에요.
      </p>
      <div className="overflow-x-auto">
        {/* 휴대폰: 가구원마다 카드로 — 비율이 3개 이상이면 390px에서 오른쪽 열이 잘렸다 */}
        <ul className="space-y-2 sm:hidden">
          {rows.map((r) => (
            <li key={r.household} className="rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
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
            </li>
          ))}
        </ul>
        {/* 비율이 하나면 휴대폰 폭에 맞추고, 여러 개일 때만 가로 스크롤 */}
        <table
          className="hidden w-full whitespace-nowrap text-right text-[14px] sm:table"
          style={{ minWidth: 60 + 110 * percents.length }}
        >
          <thead>
            <tr className="text-[var(--text-subtle)]">
              <th className="py-1.5 text-left font-semibold">가구원</th>
              {percents.map((p) => (
                <th key={p} className="py-1.5 font-semibold">{p}% 이하</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.household} className="border-t border-[var(--border)]">
                <td className="py-1.5 text-left text-[var(--text)]">{r.household}인</td>
                {r.amounts.map((a, i) => (
                  <td key={i} className="py-1.5 font-semibold" style={{ color: i === 0 ? color : undefined }}>{won(a)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[13px] leading-relaxed text-[var(--text-subtle)]">
        출처: 보건복지부 {MEDIAN_YEAR}년 기준 중위소득 고시. 실제 심사는 소득에 재산 환산액을 더한 &lsquo;소득인정액&rsquo;으로 하는 경우가 많아요.{" "}
        <Link href="/calculator/welfare" className="underline">내 소득은 몇 %인지 계산하기 →</Link>
      </p>
    </section>
  );
}
