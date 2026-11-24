"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import CalcIcon from "@/components/CalcIcon";
import type { CalcNextStep } from "@/lib/detail-blocks";
import CalcNextSteps from "@/components/CalcNextSteps";
import { track } from "@/lib/track";
import { calcJeonse, type JeonseRegion, type JeonseRules } from "@/lib/calc-rules";

// 법정 수치·계산식은 lib/calc-rules.ts 한 곳에서 관리한다 — 화면에 쓰는 값은 서버가 DB(calc_rule)에서 읽어 prop 으로 준다.
const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");
const eok = (n: number) => (n >= 100_000_000 ? `${Math.round(n / 1_000_000) / 100}억 원` : `${fmt(n)}원`);

const comma = (raw: string) => {
  const v = raw.replace(/[^0-9]/g, "");
  return v ? Number(v).toLocaleString("ko-KR") : "";
};
const toNum = (s: string) => Number((s || "0").replace(/,/g, ""));

export default function JeonseLoanCalculator({ rules, nextSteps }: { rules: JeonseRules; nextSteps: CalcNextStep[] }) {
  const [deposit, setDeposit] = useState("");
  const [income, setIncome] = useState("");
  const [region, setRegion] = useState<JeonseRegion>("capital");
  const [newlywed, setNewlywed] = useState(false);
  const [youth, setYouth] = useState(false);
  const [twoKids, setTwoKids] = useState(false);
  const [newborn, setNewborn] = useState(false);
  const [dual, setDual] = useState(false);
  const [calculated, setCalculated] = useState(false);

  const result = useMemo(
    () => calcJeonse({ deposit: toNum(deposit), income: toNum(income), region, newlywed, youth, twoKids, newborn, dualIncome: dual }, rules),
    [deposit, income, region, newlywed, youth, twoKids, newborn, dual, rules]
  );

  const canCalc = toNum(deposit) > 0 && toNum(income) > 0;

  const field = "w-full rounded-[var(--r-md)] border border-[var(--border)] px-4 py-3 pr-10 text-right text-sm font-semibold text-[var(--text)] transition-all focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20";
  const toggle = (on: boolean) =>
    `rounded-[var(--r-md)] border px-3 py-2.5 text-xs font-semibold transition-all ${
      on
        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"
        : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:border-[var(--accent-border)]"
    }`;

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="mx-auto max-w-2xl px-4 py-10">

        {/* 헤더 */}
        <div className="mb-6">
          <Link href="/calculator" className="mb-4 inline-flex items-center gap-1 text-xs text-[var(--text-subtle)] transition-colors hover:text-[var(--text)]">
            <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            계산기 목록
          </Link>
          <div className="mb-2 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-[var(--r-md)] bg-[var(--accent-soft)] text-[var(--accent-dark)]">
              <CalcIcon name="jeonse-loan" className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-[var(--text)]">전세대출 한도·이자 비교 계산기</h1>
              <p className="text-xs text-[var(--text-subtle)]">{rules.year}년 주택도시기금 금리 기준 · 버팀목·청년·신혼·신생아 특례</p>
            </div>
          </div>
        </div>

        {/* 조건 안내 */}
        <div className="mb-4 space-y-1 rounded-[var(--r-lg)] border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4 text-xs text-[var(--text)]">
          <p className="font-semibold text-[var(--text)]">공통 조건</p>
          <p>① 세대주와 세대원 전원이 무주택이어야 해요</p>
          <p>② 부부합산 순자산 {eok(rules.netAssetCap)} 이하</p>
          <p>③ 임대차계약을 맺고 보증금의 5% 이상을 냈어야 해요</p>
        </div>

        {/* 입력 카드 */}
        <div className="space-y-5 rounded-[var(--r-lg)] border border-[var(--border)] bg-white p-6 shadow-xs">

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--text)]">임차보증금 (전세금)</label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  value={deposit}
                  onChange={(e) => { setDeposit(comma(e.target.value)); setCalculated(false); }}
                  placeholder="예: 300,000,000"
                  className={field}
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-[var(--text-subtle)]">원</span>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--text)]">부부합산 연소득</label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  value={income}
                  onChange={(e) => { setIncome(comma(e.target.value)); setCalculated(false); }}
                  placeholder="예: 40,000,000"
                  className={field}
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-[var(--text-subtle)]">원</span>
              </div>
            </div>
          </div>

          {/* 지역 */}
          <div>
            <label className="mb-2 block text-xs font-semibold text-[var(--text)]">집 소재지</label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { v: "capital" as const, label: "수도권 (서울·경기·인천)" },
                { v: "local" as const, label: "지방 (금리 0.2%p 낮음)" },
              ].map((o) => (
                <button
                  key={o.v}
                  onClick={() => { setRegion(o.v); setCalculated(false); }}
                  aria-pressed={region === o.v}
                  className={toggle(region === o.v)}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          {/* 해당 조건 */}
          <div>
            <label className="mb-2 block text-xs font-semibold text-[var(--text)]">해당하는 조건 (여러 개 선택)</label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[
                { on: newlywed, set: setNewlywed, label: "혼인 7년 이내" },
                { on: youth, set: setYouth, label: "만 19~34세" },
                { on: twoKids, set: setTwoKids, label: "2자녀 이상" },
                { on: newborn, set: setNewborn, label: "출산·입양 2년 이내" },
                { on: dual, set: setDual, label: "맞벌이" },
              ].map((o) => (
                <button
                  key={o.label}
                  onClick={() => { o.set(!o.on); setCalculated(false); }}
                  aria-pressed={o.on}
                  className={toggle(o.on)}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[13px] text-[var(--text-subtle)]">
              조건을 고르면 그 상품까지 함께 비교해요. 해당하지 않는 상품은 &lsquo;대상 아님&rsquo;으로 표시돼요.
            </p>
          </div>

          <button
            onClick={() => { if (!canCalc) return; setCalculated(true); track("calc_submit", { calc: "jeonse-loan" }); }}
            disabled={!canCalc}
            className="w-full rounded-[var(--r-md)] bg-[var(--accent)] py-3.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[var(--accent-dark)] disabled:bg-[var(--surface-muted)] disabled:text-[var(--text-subtle)]"
          >
            한도·이자 비교하기
          </button>
        </div>

        {/* 결과 */}
        {calculated && (
          <div className="mt-4 space-y-3">
            {result.best ? (
              <div className="rounded-[var(--r-lg)] bg-[var(--accent)] p-6 text-white">
                <p className="mb-1 text-xs font-medium text-white/70">내 조건에서 가장 유리한 상품</p>
                <p className="mb-1 text-2xl font-extrabold">{result.best.name}</p>
                <p className="mb-1 text-sm text-white/90">
                  한도 {eok(result.best.limit)} · 연 {result.best.rate}% · 월 이자 {fmt(result.best.monthlyInterest)}원
                </p>
                <p className="text-xs text-white/80">
                  {result.saving > 0
                    ? `가장 비싼 상품보다 월 ${fmt(result.saving)}원 적어요 (연 ${fmt(result.saving * 12)}원)`
                    : "비교 가능한 상품이 하나예요"}
                </p>
              </div>
            ) : (
              <div className="rounded-[var(--r-lg)] border border-[var(--border)] bg-white p-6 shadow-xs">
                <p className="text-sm font-bold text-[var(--text)]">이 조건에서는 대상 상품이 없어요</p>
                <p className="mt-1 text-sm text-[var(--text-muted)]">
                  소득이나 보증금이 상품별 기준을 넘었어요. 아래 표에서 어느 조건이 걸렸는지 확인해 보세요.
                </p>
              </div>
            )}

            {/* 비교 표 */}
            <div className="rounded-[var(--r-lg)] border border-[var(--border)] bg-white p-5 shadow-xs">
              <h2 className="mb-3 text-sm font-bold text-[var(--text)]">상품별 비교</h2>
              {/* 휴대폰: 상품마다 카드로 — 520px 표는 계산을 돌리면 오른쪽 열이 잘렸다 */}
              <ul className="space-y-2 sm:hidden">
                {result.results.map((r) => (
                  <li
                    key={r.id}
                    className={`rounded-[var(--r-md)] border p-3 ${
                      result.best?.id === r.id ? "border-[var(--accent-border)] bg-[var(--accent-soft)]" : "border-[var(--border)]"
                    }`}
                  >
                    <p className={`text-[14px] font-semibold ${r.eligible ? "text-[var(--text)]" : "text-[var(--text-subtle)]"}`}>
                      {r.name}
                      {result.best?.id === r.id && <span className="ml-1.5 text-[11px] font-bold text-[var(--accent-dark)]">유리</span>}
                    </p>
                    {!r.eligible && <p className="mt-0.5 text-[12.5px] text-[var(--text-subtle)]">{r.reason}</p>}
                    <dl className="mt-2 grid grid-cols-3 gap-2 text-[13px]">
                      <div>
                        <dt className="text-[12px] text-[var(--text-subtle)]">한도</dt>
                        <dd className="mt-0.5 font-semibold text-[var(--text)]">{r.eligible ? eok(r.limit) : "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-[12px] text-[var(--text-subtle)]">금리</dt>
                        <dd className="mt-0.5 font-semibold text-[var(--text)]">{r.eligible ? `연 ${r.rate}%` : "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-[12px] text-[var(--text-subtle)]">월 이자</dt>
                        <dd className={`mt-0.5 font-semibold ${result.best?.id === r.id ? "text-[var(--accent-dark)]" : "text-[var(--text)]"}`}>
                          {r.eligible ? `${fmt(r.monthlyInterest)}원` : "—"}
                        </dd>
                      </div>
                    </dl>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full min-w-[520px] text-xs">
                  <thead>
                    <tr className="text-[var(--text-muted)]">
                      <th className="py-1.5 pr-2 text-left font-semibold">상품</th>
                      <th className="py-1.5 pr-2 text-right font-semibold">한도</th>
                      <th className="py-1.5 pr-2 text-right font-semibold">금리</th>
                      <th className="py-1.5 text-right font-semibold">월 이자</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {result.results.map((r) => (
                      <tr key={r.id} className={result.best?.id === r.id ? "bg-[var(--accent-soft)]" : ""}>
                        <td className="py-2 pr-2 align-top">
                          <span className={`font-semibold ${r.eligible ? "text-[var(--text)]" : "text-[var(--text-subtle)]"}`}>{r.name}</span>
                          {!r.eligible && <span className="mt-0.5 block text-[13px] text-[var(--text-subtle)]">{r.reason}</span>}
                        </td>
                        <td className="py-2 pr-2 text-right align-top font-medium text-[var(--text-muted)]">
                          {r.eligible ? eok(r.limit) : "—"}
                        </td>
                        <td className="py-2 pr-2 text-right align-top font-medium text-[var(--text-muted)]">
                          {r.eligible ? `연 ${r.rate}%` : "—"}
                        </td>
                        <td className={`py-2 text-right align-top font-semibold ${result.best?.id === r.id ? "text-[var(--accent-dark)]" : "text-[var(--text)]"}`}>
                          {r.eligible ? `${fmt(r.monthlyInterest)}원` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-[13px] text-[var(--text-subtle)]">
                한도는 호당 한도와 보증금의 70~80% 중 작은 금액이에요. 월 이자는 만기일시상환(이자만 납부) 기준이에요.
              </p>
            </div>

            {result.best && (
              <div className="space-y-1 rounded-[var(--r-md)] border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4 text-xs text-[var(--accent-dark)]">
                <p className="font-semibold">신청 전에 확인하세요</p>
                <p>• 신규 계약은 잔금일·전입일 중 빠른 날부터 3개월 안에 신청해야 해요.</p>
                <p>• 우대금리를 받으면 최대 0.5%p까지 낮아져요 (수급·차상위·한부모 1.0%p, 다자녀 0.7%p).</p>
                <p>• 실제 한도·금리는 수탁은행 심사로 정해져요. 이 계산은 참고용이에요.</p>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Link href="/compare/jeonse-loan" className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--border)] bg-white px-3.5 text-[14px] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]">
                버팀목 vs 신생아 특례 비교 →
              </Link>
              <Link href="/guide/jeonse-home" className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--border)] bg-white px-3.5 text-[14px] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]">
                전세·내집마련 준비 패키지 →
              </Link>
            </div>
            <CalcNextSteps items={nextSteps} calc="jeonse-loan" />
          </div>
        )}

        <div className="mt-6 text-center">
          <a
            href="https://nhuf.molit.go.kr"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-dark)] hover:text-[var(--accent-dark)]"
          >
            주택도시기금에서 한도·금리 확인·신청 →
          </a>
        </div>
      </div>
    </div>
  );
}
