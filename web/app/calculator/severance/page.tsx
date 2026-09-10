"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import CalcIcon from "@/components/CalcIcon";

const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");

// ── 퇴직소득세 간이 계산 (2025년 기준) ──────────────────────
// 실제 퇴직소득세는 복잡하나, 근사치 계산 (참고용)
function calcSeveranceTax(severance: number, workYears: number): number {
  if (workYears < 1) return 0;
  // 퇴직소득공제: 근속연수공제
  const yearsDeduction =
    workYears <= 5  ? workYears * 300_000 :
    workYears <= 10 ? 1_500_000 + (workYears - 5) * 500_000 :
    workYears <= 20 ? 4_000_000 + (workYears - 10) * 800_000 :
                     12_000_000 + (workYears - 20) * 1_200_000;

  const taxBase = Math.max(0, severance - yearsDeduction);
  // 환산급여: (taxBase / 근속연수) × 12
  const annualEquiv = (taxBase / workYears) * 12;
  // 환산급여공제
  const annualDeduction =
    annualEquiv <= 8_000_000  ? annualEquiv :
    annualEquiv <= 20_000_000 ? 8_000_000 + (annualEquiv - 8_000_000)  * 0.6 :
    annualEquiv <= 40_000_000 ? 15_200_000 + (annualEquiv - 20_000_000) * 0.55 :
    annualEquiv <= 60_000_000 ? 26_200_000 + (annualEquiv - 40_000_000) * 0.45 :
    annualEquiv <= 100_000_000? 35_200_000 + (annualEquiv - 60_000_000) * 0.35 :
                                49_200_000 + (annualEquiv - 100_000_000) * 0.24;
  const taxableAnnual = Math.max(0, annualEquiv - annualDeduction);
  // 세율 적용 (기본세율)
  const incomeTax =
    taxableAnnual <= 14_000_000  ? taxableAnnual * 0.06 :
    taxableAnnual <= 50_000_000  ? 840_000 + (taxableAnnual - 14_000_000) * 0.15 :
    taxableAnnual <= 88_000_000  ? 6_240_000 + (taxableAnnual - 50_000_000) * 0.24 :
    taxableAnnual <= 150_000_000 ? 15_360_000 + (taxableAnnual - 88_000_000) * 0.35 :
    taxableAnnual <= 300_000_000 ? 37_060_000 + (taxableAnnual - 150_000_000) * 0.38 :
    taxableAnnual <= 500_000_000 ? 94_060_000 + (taxableAnnual - 300_000_000) * 0.40 :
                                   174_060_000 + (taxableAnnual - 500_000_000) * 0.42;
  // 환산세액 → 퇴직소득 산출세액
  const retirementTax = (incomeTax / 12) * workYears;
  return Math.max(0, retirementTax * 1.1); // 지방소득세 10% 포함
}

export default function SeverancePage() {
  const [joinDate, setJoinDate]   = useState("");
  const [leaveDate, setLeaveDate] = useState("");
  const [monthly, setMonthly]     = useState("");
  const [bonus, setBonus]         = useState("");     // 연간 상여금
  const [calculated, setCalculated] = useState(false);

  const result = useMemo(() => {
    if (!joinDate || !leaveDate || !monthly) return null;
    const join  = new Date(joinDate);
    const leave = new Date(leaveDate);
    const diffMs = leave.getTime() - join.getTime();
    if (diffMs <= 0) return null;

    const totalDays  = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    const workYears  = totalDays / 365;

    if (workYears < 1) return { tooShort: true as const, totalDays, workYears };

    const monthlyNum = Number(monthly.replace(/,/g, ""));
    const bonusNum   = Number((bonus || "0").replace(/,/g, ""));

    // 평균임금 = (3개월 급여 + 3개월치 상여금) / 3개월 실제 일수(91일)
    const threeMonthPay = monthlyNum * 3 + (bonusNum / 12) * 3;
    const avgDailyPay   = threeMonthPay / 91;

    // 퇴직금 = 평균임금 × 30일 × (근속일수 / 365)
    const severance    = avgDailyPay * 30 * workYears;
    const tax          = calcSeveranceTax(severance, workYears);
    const afterTax     = severance - tax;

    // 연수·월수·일 분해
    const years  = Math.floor(workYears);
    const months = Math.floor((workYears - years) * 12);
    const days   = Math.floor(totalDays - years * 365 - months * 30);

    return { tooShort: false as const, severance, tax, afterTax, avgDailyPay, workYears, years, months, days, totalDays };
  }, [joinDate, leaveDate, monthly, bonus]);

  const canCalc = joinDate && leaveDate && monthly;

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
            <div className="flex h-10 w-10 items-center justify-center rounded-[var(--r-md)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"><CalcIcon name="severance" className="h-5 w-5" /></div>
            <div>
              <h1 className="text-xl font-extrabold text-[var(--text)]">퇴직금 계산기</h1>
              <p className="text-xs text-[var(--text-subtle)]">2025년 근로기준법 기준</p>
            </div>
          </div>
        </div>

        {/* 입력 카드 */}
        <div className="bg-white rounded-[var(--r-lg)] border border-[var(--border)] shadow-sm p-6 space-y-5">

          {/* 근무 기간 */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--text)] mb-1.5">입사일</label>
              <input
                type="date"
                value={joinDate}
                onChange={(e) => { setJoinDate(e.target.value); setCalculated(false); }}
                className="w-full px-3 py-2.5 rounded-[var(--r-md)] text-sm text-[var(--text)] bg-white border border-[var(--border)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)] transition-all"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text)] mb-1.5">퇴사일</label>
              <input
                type="date"
                value={leaveDate}
                onChange={(e) => { setLeaveDate(e.target.value); setCalculated(false); }}
                className="w-full px-3 py-2.5 rounded-[var(--r-md)] text-sm text-[var(--text)] bg-white border border-[var(--border)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)] transition-all"
              />
            </div>
          </div>

          {/* 근속 기간 미리보기 */}
          {result && !result.tooShort && (
            <div className="rounded-[var(--r-md)] bg-[var(--accent-soft)] border border-[var(--accent-border)] px-4 py-2.5 flex items-center gap-2">
              <span className="text-[var(--accent)] text-sm">📅</span>
              <span className="text-xs text-[var(--accent-dark)] font-medium">
                근속 {result.years}년 {result.months}개월 {result.days}일 (총 {result.totalDays.toLocaleString()}일)
              </span>
            </div>
          )}
          {result?.tooShort && (
            <div className="rounded-[var(--r-md)] bg-[var(--accent-soft)] border border-[var(--accent-border)] px-4 py-2.5 text-xs text-[var(--accent-dark)] font-medium">
              근속 1년 미만은 퇴직금이 발생하지 않습니다
            </div>
          )}

          {/* 월 평균임금 */}
          <div>
            <label className="block text-xs font-semibold text-[var(--text)] mb-1">
              최근 3개월 월 평균임금
            </label>
            <p className="text-[11px] text-[var(--text-subtle)] mb-2">기본급 + 수당 포함, 세전 금액</p>
            <div className="relative">
              <input
                type="text"
                inputMode="numeric"
                value={monthly}
                onChange={(e) => {
                  const v = e.target.value.replace(/[^0-9]/g, "");
                  setMonthly(v ? Number(v).toLocaleString("ko-KR") : "");
                  setCalculated(false);
                }}
                placeholder="예: 3,000,000"
                className="w-full px-4 py-3 pr-10 rounded-[var(--r-md)] text-sm text-[var(--text)] bg-white border border-[var(--border)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)] transition-all text-right font-semibold"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--text-subtle)] text-xs">원</span>
            </div>
          </div>

          {/* 연간 상여금 (선택) */}
          <div>
            <label className="block text-xs font-semibold text-[var(--text)] mb-1">
              연간 상여금 <span className="text-[var(--text-subtle)] font-normal">(선택)</span>
            </label>
            <p className="text-[11px] text-[var(--text-subtle)] mb-2">정기 상여·성과급 등 연 합계 (없으면 비워두세요)</p>
            <div className="relative">
              <input
                type="text"
                inputMode="numeric"
                value={bonus}
                onChange={(e) => {
                  const v = e.target.value.replace(/[^0-9]/g, "");
                  setBonus(v ? Number(v).toLocaleString("ko-KR") : "");
                  setCalculated(false);
                }}
                placeholder="예: 6,000,000"
                className="w-full px-4 py-3 pr-10 rounded-[var(--r-md)] text-sm text-[var(--text)] bg-white border border-[var(--border)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)] transition-all text-right font-semibold"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--text-subtle)] text-xs">원</span>
            </div>
          </div>

          <button
            onClick={() => canCalc && setCalculated(true)}
            disabled={!canCalc}
            className="w-full py-3.5 bg-[var(--accent)] hover:bg-[var(--accent-dark)] disabled:bg-[var(--surface-muted)] disabled:text-[var(--text-subtle)] text-white rounded-[var(--r-md)] font-semibold text-sm transition-colors shadow-sm"
          >
            퇴직금 계산하기
          </button>
        </div>

        {/* 결과 */}
        {calculated && result && !result.tooShort && (
          <div className="mt-4 space-y-3">

            {/* 메인 결과 */}
            <div className="bg-[var(--accent)] rounded-[var(--r-lg)] p-6 text-white">
              <p className="text-[var(--border-strong)] text-xs font-medium mb-1">예상 퇴직금</p>
              <p className="text-3xl font-extrabold mb-1">{fmt(result.severance)}원</p>
              <p className="text-[var(--text-subtle)] text-xs">
                일 평균임금 {fmt(result.avgDailyPay)}원 × 30일 × {result.workYears.toFixed(2)}년
              </p>
            </div>

            {/* 상세 */}
            <div className="bg-white rounded-[var(--r-lg)] border border-[var(--border)] shadow-sm p-5 space-y-3">
              <h2 className="text-sm font-bold text-[var(--text)]">상세 내역</h2>
              {[
                { label: "퇴직금 (세전)", value: `${fmt(result.severance)}원` },
                { label: "퇴직소득세 (지방세 포함, 추정)", value: `- ${fmt(result.tax)}원`, sub: true },
                { label: "세후 실수령액", value: `${fmt(result.afterTax)}원`, highlight: true },
              ].map((row) => (
                <div key={row.label} className={`flex justify-between items-center py-2 ${row.highlight ? "border-t border-[var(--border)]" : ""}`}>
                  <span className={`text-sm ${row.sub ? "text-[var(--text-subtle)]" : row.highlight ? "font-bold text-[var(--text)]" : "text-[var(--text-muted)]"}`}>
                    {row.label}
                  </span>
                  <span className={`text-sm font-semibold ${row.highlight ? "text-[var(--accent-dark)] text-base" : row.sub ? "text-[var(--accent)]" : "text-[var(--text)]"}`}>
                    {row.value}
                  </span>
                </div>
              ))}
            </div>

            {/* 안내 */}
            <div className="rounded-[var(--r-md)] bg-[var(--accent-soft)] border border-[var(--accent-border)] p-4 text-xs text-[var(--accent-dark)] space-y-1">
              <p className="font-semibold">참고사항</p>
              <p>• 퇴직소득세는 간이 계산이며 실제와 다를 수 있습니다.</p>
              <p>• 정확한 금액은 HR 부서 또는 세무사에게 문의하세요.</p>
              <p>• 1주 15시간 미만 단기 근로자는 퇴직금이 다를 수 있습니다.</p>
            </div>
          </div>
        )}

        {/* 공식 안내 */}
        <div className="mt-6 rounded-[var(--r-md)] bg-[var(--surface-subtle)] p-4 text-xs text-[var(--text-muted)] space-y-1">
          <p className="font-semibold text-[var(--text-muted)]">계산 공식 (근로기준법)</p>
          <p>퇴직금 = 평균임금 × 30일 × (근속일수 ÷ 365)</p>
          <p>평균임금 = (최근 3개월 임금 + 3개월치 상여) ÷ 91일</p>
        </div>
      </div>
    </div>
  );
}
