"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import CalcIcon from "@/components/CalcIcon";
import type { CalcNextStep } from "@/lib/detail-blocks";
import CalcNextSteps from "@/components/CalcNextSteps";
import { track } from "@/lib/track";
import { calcSeverancePay, calcSeveranceTax, type CalcRules } from "@/lib/calc-rules";

const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");

// 퇴직금·퇴직소득세 계산식은 lib/calc-rules.ts 한 곳에서 관리한다 (근속연수공제는 2023년 이후 퇴직분 기준)
// 화면에 쓰는 기준연도는 서버가 DB(calc_rule)에서 읽어 prop 으로 준다.

export default function SeveranceCalculator({ rules, nextSteps }: { rules: CalcRules["severance"]; nextSteps: CalcNextStep[] }) {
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

    // 평균임금 = (3개월 급여 + 연 상여금의 3/12) ÷ 91일, 퇴직금 = 평균임금 × 30일 × 재직일수/365
    const { avgDaily: avgDailyPay, severance } = calcSeverancePay(monthlyNum, bonusNum, totalDays);
    const tax          = calcSeveranceTax(severance, workYears).tax;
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
              <p className="text-xs text-[var(--text-subtle)]">{rules.year}년 근로자퇴직급여 보장법·소득세법 기준</p>
            </div>
          </div>
        </div>

        {/* 입력 카드 */}
        <div className="bg-white rounded-[var(--r-lg)] border border-[var(--border)] shadow-xs p-6 space-y-5">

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
            <p className="text-[13px] text-[var(--text-subtle)] mb-2">기본급 + 수당 포함, 세전 금액</p>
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
              연간 상여금 + 연차수당 <span className="text-[var(--text-subtle)] font-normal">(선택)</span>
            </label>
            <p className="text-[13px] text-[var(--text-subtle)] mb-2">퇴직 전 1년 동안 받은 정기 상여·성과급과 연차수당의 합계 — 3/12 이 평균임금에 들어가요 (없으면 비워두세요)</p>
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
            onClick={() => { if (!canCalc) return; setCalculated(true); track("calc_submit", { calc: "severance" }); }}
            disabled={!canCalc}
            className="w-full py-3.5 bg-[var(--accent)] hover:bg-[var(--accent-dark)] disabled:bg-[var(--surface-muted)] disabled:text-[var(--text-subtle)] text-white rounded-[var(--r-md)] font-semibold text-sm transition-colors shadow-xs"
          >
            퇴직금 계산하기
          </button>
        </div>

        {/* 결과 */}
        {calculated && result && !result.tooShort && (
          <div className="mt-4 space-y-3">

            {/* 메인 결과 */}
            <div className="bg-[var(--accent)] rounded-[var(--r-lg)] p-6 text-white">
              <p className="text-white/70 text-xs font-medium mb-1">예상 퇴직금</p>
              <p className="text-3xl font-extrabold mb-1">{fmt(result.severance)}원</p>
              <p className="text-white/80 text-xs">
                일 평균임금 {fmt(result.avgDailyPay)}원 × 30일 × {result.workYears.toFixed(2)}년
              </p>
            </div>

            {/* 상세 */}
            <div className="bg-white rounded-[var(--r-lg)] border border-[var(--border)] shadow-xs p-5 space-y-3">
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
            <CalcNextSteps items={nextSteps} calc="severance" />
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
