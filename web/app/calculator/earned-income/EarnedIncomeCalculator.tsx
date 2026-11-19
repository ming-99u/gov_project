"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import CalcIcon from "@/components/CalcIcon";
import { track } from "@/lib/track";
import { EARNED_INCOME_PREV, calcEarnedIncome, type EarnedIncomeHousehold, type EarnedIncomeRules } from "@/lib/calc-rules";
import type { CalcNextStep } from "@/lib/detail-blocks";
import CalcNextSteps from "@/components/CalcNextSteps";

// 법정 수치·계산식은 lib/calc-rules.ts 한 곳에서 관리한다 — 화면에 쓰는 값은 서버가 DB(calc_rule)에서 읽어 prop 으로 준다.
/** 금액 표기 — 1억 이상은 억+만 단위로 */
const unit = (v: number) => {
  if (v >= 100_000_000) {
    const e = Math.floor(v / 100_000_000);
    const m = Math.round((v % 100_000_000) / 10_000);
    return m ? `${e}억 ${m.toLocaleString("ko-KR")}만 원` : `${e}억 원`;
  }
  return `${Math.round(v / 10_000).toLocaleString("ko-KR")}만 원`;
};
const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");

const TYPES: { v: EarnedIncomeHousehold; label: string; hint: string }[] = [
  { v: "single", label: "단독", hint: "배우자·부양자녀·70세 이상 부모 없음" },
  { v: "singleEarner", label: "홑벌이", hint: "배우자 소득 300만 원 미만 또는 부양가족 있음" },
  { v: "dual", label: "맞벌이", hint: "부부가 각각 300만 원 이상 벌어요" },
];

const comma = (raw: string) => {
  const v = raw.replace(/[^0-9]/g, "");
  return v ? Number(v).toLocaleString("ko-KR") : "";
};
const toNum = (s: string) => Number((s || "0").replace(/,/g, ""));

export default function EarnedIncomeCalculator({ rules, nextSteps }: { rules: EarnedIncomeRules; nextSteps: CalcNextStep[] }) {
  const [household, setHousehold] = useState<EarnedIncomeHousehold>("single");
  const [pay, setPay] = useState("");
  const [assets, setAssets] = useState("");
  const [late, setLate] = useState(false);
  const [calculated, setCalculated] = useState(false);

  const result = useMemo(
    () => calcEarnedIncome({ household, grossPay: toNum(pay), assets: toNum(assets), late }, rules),
    [household, pay, assets, late, rules]
  );

  const canCalc = toNum(pay) > 0;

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
              <CalcIcon name="earned-income" className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-[var(--text)]">근로장려금 계산기</h1>
              <p className="text-xs text-[var(--text-subtle)]">
                {EARNED_INCOME_PREV.year + 1}년 귀속(2026년 신청) · 최대 {unit(rules.maxAmount.single)}~{unit(rules.maxAmount.dual)}
              </p>
            </div>
          </div>
        </div>

        {/* 조건 안내 */}
        <div className="mb-4 space-y-1 rounded-[var(--r-lg)] border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4 text-xs text-[var(--text)]">
          <p className="font-semibold text-[var(--text)]">받을 수 있는 조건</p>
          <p>① 부부합산 총소득이 단독 {unit(rules.incomeCap.single)}, 홑벌이 {unit(rules.incomeCap.singleEarner)}, 맞벌이 {unit(rules.incomeCap.dual)} 미만</p>
          <p>② 가구원 전체 재산 합계 {unit(rules.assetCap)} 미만 (부채는 빼지 않아요)</p>
          <p>③ 2025년에 근로·사업·종교인 소득이 있어요 (사업자는 업종별 조정률을 곱해요)</p>
        </div>

        {/* 입력 카드 */}
        <div className="space-y-5 rounded-[var(--r-lg)] border border-[var(--border)] bg-white p-6 shadow-xs">

          {/* 가구유형 */}
          <div>
            <label className="mb-2 block text-xs font-semibold text-[var(--text)]">가구유형</label>
            <div className="grid grid-cols-3 gap-2">
              {TYPES.map((t) => (
                <button
                  key={t.v}
                  onClick={() => { setHousehold(t.v); setCalculated(false); }}
                  aria-pressed={household === t.v}
                  className={`rounded-[var(--r-md)] border px-2 py-3 text-xs font-semibold transition-all ${
                    household === t.v
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"
                      : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:border-[var(--accent-border)]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[13px] text-[var(--text-subtle)]">
              {TYPES.find((t) => t.v === household)?.hint}
            </p>
          </div>

          {/* 총급여액 */}
          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--text)]">부부합산 총급여액 등 (연)</label>
            <p className="mb-2 text-[13px] text-[var(--text-subtle)]">근로소득 + 사업소득(총수입 × 업종별 조정률) + 종교인소득</p>
            <div className="relative">
              <input
                type="text"
                inputMode="numeric"
                value={pay}
                onChange={(e) => { setPay(comma(e.target.value)); setCalculated(false); }}
                placeholder="예: 15,000,000"
                className="w-full rounded-[var(--r-md)] border border-[var(--border)] px-4 py-3 pr-10 text-right text-sm font-semibold text-[var(--text)] transition-all focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-[var(--text-subtle)]">원</span>
            </div>
          </div>

          {/* 재산 */}
          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--text)]">가구원 재산 합계</label>
            <p className="mb-2 text-[13px] text-[var(--text-subtle)]">주택·전세금·예금·자동차 등. {unit(rules.assetCutStart)} 이상이면 50%만 지급돼요</p>
            <div className="relative">
              <input
                type="text"
                inputMode="numeric"
                value={assets}
                onChange={(e) => { setAssets(comma(e.target.value)); setCalculated(false); }}
                placeholder="예: 80,000,000"
                className="w-full rounded-[var(--r-md)] border border-[var(--border)] px-4 py-3 pr-10 text-right text-sm font-semibold text-[var(--text)] transition-all focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-[var(--text-subtle)]">원</span>
            </div>
          </div>

          {/* 신청 시기 */}
          <div>
            <label className="mb-2 block text-xs font-semibold text-[var(--text)]">신청 시기</label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { v: false, label: "정기 신청 (5.1~6.1)" },
                { v: true, label: "기한 후 (12.1까지, 95%)" },
              ].map((o) => (
                <button
                  key={String(o.v)}
                  onClick={() => { setLate(o.v); setCalculated(false); }}
                  aria-pressed={late === o.v}
                  className={`rounded-[var(--r-md)] border py-2.5 text-xs font-semibold transition-all ${
                    late === o.v
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"
                      : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:border-[var(--accent-border)]"
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={() => { if (!canCalc) return; setCalculated(true); track("calc_submit", { calc: "earned-income" }); }}
            disabled={!canCalc}
            className="w-full rounded-[var(--r-md)] bg-[var(--accent)] py-3.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[var(--accent-dark)] disabled:bg-[var(--surface-muted)] disabled:text-[var(--text-subtle)]"
          >
            근로장려금 계산하기
          </button>
        </div>

        {/* 결과 */}
        {calculated && (
          <div className="mt-4 space-y-3">
            {result.eligible ? (
              <>
                <div className="rounded-[var(--r-lg)] bg-[var(--accent)] p-6 text-white">
                  <p className="mb-1 text-xs font-medium text-white/70">예상 근로장려금</p>
                  <p className="mb-1 text-3xl font-extrabold">{fmt(result.amount)}원</p>
                  <p className="text-xs text-white/80">
                    최대 {unit(result.max)} 중 {Math.round(result.ratio * 100)}% · {result.step === "rise" ? "점증 구간" : result.step === "flat" ? "평탄 구간" : "점감 구간"}
                  </p>
                </div>

                <div className="space-y-3 rounded-[var(--r-lg)] border border-[var(--border)] bg-white p-5 shadow-xs">
                  <h2 className="text-sm font-bold text-[var(--text)]">계산 내역</h2>
                  {[
                    { label: "산정액 (총급여액 등 기준)", value: `${fmt(result.raw)}원` },
                    { label: `재산 감액 (${unit(rules.assetCutStart)} 이상 50%)`, value: result.assetCut < 1 ? "−50%" : "해당 없음" },
                    { label: "기한 후 신청 감액 (5%)", value: result.lateCut < 1 ? "−5%" : "해당 없음" },
                    { label: "최종 예상액", value: `${fmt(result.amount)}원`, highlight: true },
                  ].map((row) => (
                    <div key={row.label} className={`flex items-center justify-between py-1.5 ${row.highlight ? "border-t border-[var(--border)] pt-3" : ""}`}>
                      <span className={`text-sm ${row.highlight ? "font-bold text-[var(--text)]" : "text-[var(--text-muted)]"}`}>{row.label}</span>
                      <span className={`text-sm font-semibold ${row.highlight ? "text-[var(--accent-dark)]" : "text-[var(--text)]"}`}>{row.value}</span>
                    </div>
                  ))}
                </div>

                <div className="rounded-[var(--r-md)] border border-[var(--border)] bg-white p-5 shadow-xs">
                  <h2 className="mb-3 text-sm font-bold text-[var(--text)]">가구유형별 구간</h2>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-[var(--text-muted)]">
                        <th className="py-1.5 text-left font-semibold">총급여액 등</th>
                        <th className="py-1.5 text-center font-semibold">단독</th>
                        <th className="py-1.5 text-center font-semibold">홑벌이</th>
                        <th className="py-1.5 text-center font-semibold">맞벌이</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {[
                        ["점증 구간", `${unit(rules.riseEnd.single)} 미만`, `${unit(rules.riseEnd.singleEarner)} 미만`, `${unit(rules.riseEnd.dual)} 미만`],
                        ["평탄 (최대)", `${unit(rules.flatEnd.single)} 미만`, `${unit(rules.flatEnd.singleEarner)} 미만`, `${unit(rules.flatEnd.dual)} 미만`],
                        ["점감 구간", `${unit(rules.incomeCap.single)} 미만`, `${unit(rules.incomeCap.singleEarner)} 미만`, `${unit(rules.incomeCap.dual)} 미만`],
                        ["최대 지급액", unit(rules.maxAmount.single), unit(rules.maxAmount.singleEarner), unit(rules.maxAmount.dual)],
                      ].map(([label, ...cells]) => (
                        <tr key={label}>
                          <td className="py-1.5 text-[var(--text-muted)]">{label}</td>
                          {cells.map((c, i) => (
                            <td key={i} className="py-1.5 text-center font-medium text-[var(--text-muted)]">{c}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-2 text-[13px] text-[var(--text-subtle)]">단독 400만 원·홑벌이 700만 원·맞벌이 800만 원까지는 번 만큼 비례해서 늘어나요.</p>
                </div>

                <div className="space-y-1 rounded-[var(--r-md)] border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4 text-xs text-[var(--accent-dark)]">
                  <p className="font-semibold">신청 전에 확인하세요</p>
                  <p>• 정기 신청은 5월 1일~6월 1일, 기한 후 신청은 12월 1일까지예요. 기한 후에는 95%만 받아요.</p>
                  <p>• 자녀장려금은 따로 신청해요 (18세 미만 자녀, 부부합산 7,000만 원 미만).</p>
                  <p>• 실제 결정액은 국세청의 소득·재산 심사로 정해져요.</p>
                </div>
              </>
            ) : (
              <div className="space-y-3 rounded-[var(--r-lg)] border border-[var(--border)] bg-white p-6 shadow-xs">
                <p className="text-sm font-bold text-[var(--text)]">이 조건으로는 근로장려금을 받기 어려워요</p>
                <p className="text-sm text-[var(--text-muted)]">
                  {result.reason === "income"
                    ? `부부합산 총소득이 ${unit(result.cap)} 기준을 넘었어요. 총소득은 근로소득에 이자·배당·연금소득까지 더한 금액이에요.`
                    : result.reason === "asset"
                      ? `가구원 재산 합계가 ${unit(rules.assetCap)} 이상이에요. 부채는 차감하지 않아요.`
                      : "산정액이 최소 지급 기준(1만 5천 원)보다 적어요. 소득이 아주 낮으면 금액이 0원이 될 수 있어요."}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Link href="/calculator/welfare" className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--border)] bg-[var(--bg)] px-3.5 text-[14px] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]">
                    복지 자격 진단 →
                  </Link>
                  <Link href="/guide/after-quitting" className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--border)] bg-[var(--bg)] px-3.5 text-[14px] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]">
                    퇴사·구직 지원 보기 →
                  </Link>
                </div>
              </div>
            )}

            {/* 계산 결과 바로 아래 — 지금 접수 중인 지원사업·준비서류로 이어 준다 (lib/calc-next-steps.ts) */}
            <CalcNextSteps items={nextSteps} calc="earned-income" />
          </div>
        )}

        <div className="mt-6 text-center">
          <a
            href="https://www.hometax.go.kr"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-dark)] hover:text-[var(--accent-dark)]"
          >
            홈택스에서 근로장려금 신청·모의계산 →
          </a>
        </div>
      </div>
    </div>
  );
}
