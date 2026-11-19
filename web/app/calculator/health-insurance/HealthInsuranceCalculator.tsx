"use client";

import { useState, useMemo, useRef, useEffect } from "react";
import Link from "next/link";
import CalcIcon from "@/components/CalcIcon";
import type { CalcNextStep } from "@/lib/detail-blocks";
import CalcNextSteps from "@/components/CalcNextSteps";
import { track } from "@/lib/track";
import { calcInsurance, type InsuranceRules } from "@/lib/calc-rules";

// 요율·상한은 lib/calc-rules.ts 한 곳에서 관리한다 — 화면에 쓰는 값은 서버가 DB(calc_rule)에서 읽어 prop 으로 준다.
const fmt  = (n: number) => Math.round(n).toLocaleString("ko-KR");
const fmtP = (r: number) => (r * 100).toFixed(3);

export default function HealthInsuranceCalculator({ rules, nextSteps }: { rules: InsuranceRules; nextSteps: CalcNextStep[] }) {
  const [monthly, setMonthly] = useState("");

  const tracked = useRef(false);
  const result = useMemo(() => {
    const pay = Number((monthly || "0").replace(/,/g, ""));
    if (!pay) return null;

    const r = calcInsurance(pay, rules);
    const { healthWorker, ltWorker, employWorker, pensionWorker, totalWorker } = r;
    // 사업주도 같은 금액을 낸다 (고용보험은 사업주 고용안정·직업능력개발 부담분 0.25~0.85% 제외)
    const totalCompany = healthWorker + ltWorker + employWorker + pensionWorker;

    return {
      pay,
      healthWorker,
      healthCompany: healthWorker,
      ltWorker,
      ltCompany: ltWorker,
      employWorker,
      employCompany: employWorker,
      pensionWorker,
      pensionCompany: pensionWorker,
      totalWorker,
      totalCompany,
      grandTotal: totalWorker + totalCompany,
    };
  }, [monthly, rules]);

  useEffect(() => {
    if (result && !tracked.current) { tracked.current = true; track("calc_submit", { calc: "health-insurance" }); }
  }, [result]);

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="max-w-2xl mx-auto px-4 py-10">

        {/* 헤더 */}
        <div className="mb-6">
          <Link href="/calculator" className="inline-flex items-center gap-1 text-xs text-[var(--text-subtle)] hover:text-[var(--text)] mb-4 transition-colors">
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            계산기 목록
          </Link>
          <div className="flex items-center gap-3 mb-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-[var(--r-md)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"><CalcIcon name="health-insurance" className="h-5 w-5" /></div>
            <div>
              <h1 className="text-xl font-extrabold text-[var(--text)]">건강보험료 계산기</h1>
              <p className="text-xs text-[var(--text-subtle)]">{rules.year}년 요율 기준 · 직장가입자</p>
            </div>
          </div>
        </div>

        {/* 요율 안내 뱃지 */}
        <div className="flex gap-2 flex-wrap mb-4">
          {[
            { label: "건강보험", rate: `${fmtP(rules.health / 2)}%`, color: "#dc2626" },
            { label: "장기요양", rate: `${(rules.longTermOfHealth * 100).toFixed(2)}% (건보료 기준)`, color: "#d97706" },
            { label: "고용보험", rate: `${(rules.employWorker * 100).toFixed(1)}%`,  color: "#0891b2" },
            { label: "국민연금", rate: `${((rules.pension / 2) * 100).toFixed(2)}%`,  color: "#6366f1" },
          ].map((b) => (
            <span key={b.label} className="inline-flex items-center gap-1 text-[13px] font-semibold px-2.5 py-1 rounded-full bg-white border border-[var(--border)] shadow-xs">
              <span style={{ color: b.color }}>{b.label}</span>
              <span className="text-[var(--text-subtle)]">{b.rate}</span>
            </span>
          ))}
        </div>

        {/* 입력 */}
        <div className="bg-white rounded-[var(--r-lg)] border border-[var(--border)] shadow-xs p-6">
          <label className="block text-xs font-semibold text-[var(--text)] mb-1">월 보수 (보수월액)</label>
          <p className="text-[13px] text-[var(--text-subtle)] mb-3">세전 월 급여 기준 · 식대 등 비과세 제외한 실질 보수</p>
          <div className="relative">
            <input
              type="text"
              inputMode="numeric"
              value={monthly}
              onChange={(e) => {
                const v = e.target.value.replace(/[^0-9]/g, "");
                setMonthly(v ? Number(v).toLocaleString("ko-KR") : "");
              }}
              placeholder="예: 3,000,000"
              className="w-full px-4 py-3.5 pr-10 rounded-[var(--r-md)] text-sm text-[var(--text)] border border-[var(--border)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)] transition-all text-right text-lg font-semibold"
            />
            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--text-subtle)] text-xs">원</span>
          </div>
        </div>

        {/* 결과 */}
        {result && (
          <div className="mt-4 space-y-3">

            {/* 본인 부담 합계 */}
            <div className="bg-[var(--accent)] rounded-[var(--r-lg)] p-5 text-white">
              <p className="text-white/70 text-xs mb-1">월 4대보험 본인 부담 합계</p>
              <p className="text-3xl font-extrabold">{fmt(result.totalWorker)}원</p>
              <p className="text-white/80 text-xs mt-1">실수령 월급 ≈ {fmt(result.pay - result.totalWorker)}원</p>
            </div>

            {/* 항목별 상세 (근로자 vs 회사) */}
            <div className="bg-white rounded-[var(--r-lg)] border border-[var(--border)] shadow-xs overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-[var(--bg)]">
                  <tr>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-[var(--text-muted)]">항목</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-[var(--accent)]">근로자 부담</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-[var(--text-subtle)]">회사 부담</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {[
                    { label: "건강보험료",   worker: result.healthWorker,  company: result.healthCompany,  color: "#dc2626" },
                    { label: "장기요양보험료", worker: result.ltWorker,      company: result.ltCompany,      color: "#d97706" },
                    { label: "고용보험료",    worker: result.employWorker,  company: result.employCompany,  color: "#0891b2" },
                    { label: "국민연금",      worker: result.pensionWorker, company: result.pensionCompany, color: "#6366f1" },
                  ].map((row) => (
                    <tr key={row.label}>
                      <td className="px-4 py-3">
                        <span className="w-2 h-2 rounded-full inline-block mr-2" style={{ backgroundColor: row.color }} />
                        {row.label}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[var(--text)]">{fmt(row.worker)}원</td>
                      <td className="px-4 py-3 text-right text-[var(--text-subtle)]">{fmt(row.company)}원</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-[var(--bg)] border-t border-[var(--border)]">
                  <tr>
                    <td className="px-4 py-3 font-bold text-[var(--text)]">합계</td>
                    <td className="px-4 py-3 text-right font-extrabold text-[var(--accent-dark)]">{fmt(result.totalWorker)}원</td>
                    <td className="px-4 py-3 text-right font-bold text-[var(--text-muted)]">{fmt(result.totalCompany)}원</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* 연간 환산 */}
            <div className="bg-white rounded-[var(--r-lg)] border border-[var(--border)] shadow-xs p-5">
              <h3 className="text-xs font-bold text-[var(--text)] mb-3">연간 납부 추정액</h3>
              <div className="flex justify-between text-sm">
                <span className="text-[var(--text-muted)]">근로자 연간 부담</span>
                <span className="font-bold text-[var(--text)]">{fmt(result.totalWorker * 12)}원</span>
              </div>
              <div className="flex justify-between text-sm mt-2">
                <span className="text-[var(--text-muted)]">노사 합산 연간</span>
                <span className="font-semibold text-[var(--text-muted)]">{fmt((result.totalWorker + result.totalCompany) * 12)}원</span>
              </div>
            </div>

            <div className="rounded-[var(--r-md)] bg-[var(--accent-soft)] border border-[var(--accent-border)] p-4 text-xs text-[var(--accent-dark)] space-y-1">
              <p className="font-semibold">참고사항</p>
              <p>• 식대(월 20만원), 차량유지비 등 비과세 항목은 보수월액에서 제외됩니다.</p>
              <p>• 국민연금 기준소득월액: {fmt(rules.pensionFloor / 10000)}만~{fmt(rules.pensionCap / 10000)}만 원 (2026년 7월~2027년 6월). 이 범위를 벗어나면 상·하한으로 계산해요.</p>
              <p>• 건강보험 상한 보수월액: 별도 고시 기준 적용</p>
            </div>
            <CalcNextSteps items={nextSteps} calc="health-insurance" />
          </div>
        )}

        {/* 요율 출처 */}
        <div className="mt-6 rounded-[var(--r-md)] bg-[var(--surface-subtle)] p-4 text-xs text-[var(--text-muted)] space-y-1">
          <p className="font-semibold text-[var(--text-muted)]">{rules.year}년 적용 요율</p>
          <p>건강보험: {fmtP(rules.health)}% (노사 각 {fmtP(rules.health / 2)}%) | 장기요양: 건강보험료 × {(rules.longTermOfHealth * 100).toFixed(2)}%</p>
          <p>고용보험: 근로자 0.9% (사업주 0.9% + 고용안정·직업능력개발 0.25~0.85%)</p>
          <p>국민연금: {(rules.pension * 100).toFixed(1)}% (노사 각 {((rules.pension / 2) * 100).toFixed(2)}%), 기준소득월액 상한 {fmt(rules.pensionCap / 10000)}만 원</p>
        </div>
      </div>
    </div>
  );
}
