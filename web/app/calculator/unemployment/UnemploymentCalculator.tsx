"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import CalcIcon from "@/components/CalcIcon";
import type { CalcNextStep } from "@/lib/detail-blocks";
import CalcNextSteps from "@/components/CalcNextSteps";
import { track } from "@/lib/track";
import { calcUnemployment, type UnemploymentRules } from "@/lib/calc-rules";

// 법정 수치·계산식은 lib/calc-rules.ts 한 곳에서 관리한다 — 화면에 쓰는 값은 서버가 DB(calc_rule)에서 읽어 prop 으로 준다.
const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");

export default function UnemploymentCalculator({ rules, nextSteps }: { rules: UnemploymentRules; nextSteps: CalcNextStep[] }) {
  const MIN_WAGE_HOURLY = rules.minWageHourly;
  const DAILY_UPPER     = rules.dailyUpper;

  const [monthly, setMonthly]       = useState("");
  const [insuredYears, setInsuredYears] = useState("");
  const [insuredMonths, setInsuredMonths] = useState("");
  const [age, setAge]               = useState<"under50" | "over50">("under50");
  const [dailyHours, setDailyHours] = useState(8); // 1일 소정근로시간 — 하한액 계산에 쓴다
  const [calculated, setCalculated] = useState(false);

  const result = useMemo(() => {
    const monthlyNum = Number((monthly || "0").replace(/,/g, ""));
    const years  = Number(insuredYears  || 0);
    const months = Number(insuredMonths || 0);
    const totalYears = years + months / 12;

    if (!monthlyNum || totalYears < 0.5) return null; // 6개월 미만 수급 불가

    const r = calcUnemployment(
      {
        monthlyWage: monthlyNum,
        insuredYears: totalYears,
        over50: age === "over50",
        dailyHours,
      },
      rules
    );

    return {
      avgDailyWage: r.avgDailyWage,
      rawDaily: r.rawDaily,
      dailyBenefit: r.dailyBenefit,
      lowerAdjusted: r.lower,
      benefitDays: r.days,
      totalBenefit: r.total,
      monthlyBenefit: r.monthly,
      totalYears,
      isUpper: r.isUpper,
      isLower: r.isLower,
    };
  }, [monthly, insuredYears, insuredMonths, age, dailyHours, rules]);

  const canCalc = monthly && (Number(insuredYears || 0) > 0 || Number(insuredMonths || 0) >= 6);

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
            <div className="flex h-10 w-10 items-center justify-center rounded-[var(--r-md)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"><CalcIcon name="unemployment" className="h-5 w-5" /></div>
            <div>
              <h1 className="text-xl font-extrabold text-[var(--text)]">실업급여 계산기</h1>
              <p className="text-xs text-[var(--text-subtle)]">{rules.year}년 고용보험법 기준 · 최저시급 {fmt(MIN_WAGE_HOURLY)}원 · 하루 상한 {fmt(DAILY_UPPER)}원</p>
            </div>
          </div>
        </div>

        {/* 수급 조건 안내 */}
        <div className="bg-[var(--accent-soft)] border border-[var(--accent-border)] rounded-[var(--r-lg)] p-4 mb-4 text-xs text-[var(--text)] space-y-1">
          <p className="font-semibold text-[var(--text)]">수급 기본 조건 확인</p>
          <p>① 이직 전 18개월 중 피보험기간 <strong>180일(약 6개월) 이상</strong></p>
          <p>② 비자발적 이직 (권고사직·계약만료·폐업 등)</p>
          <p>③ 재취업 의사와 능력이 있는 상태</p>
        </div>

        {/* 입력 카드 */}
        <div className="bg-white rounded-[var(--r-lg)] border border-[var(--border)] shadow-xs p-6 space-y-5">

          {/* 퇴직 전 월급 */}
          <div>
            <label className="block text-xs font-semibold text-[var(--text)] mb-1">퇴직 전 월 급여 (세전)</label>
            <p className="text-[13px] text-[var(--text-subtle)] mb-2">기본급 + 정기 수당 포함</p>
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
                className="w-full px-4 py-3 pr-10 rounded-[var(--r-md)] text-sm text-[var(--text)] border border-[var(--border)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)] transition-all text-right font-semibold"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--text-subtle)] text-xs">원</span>
            </div>
          </div>

          {/* 고용(피보험) 기간 */}
          <div>
            <label className="block text-xs font-semibold text-[var(--text)] mb-2">고용보험 가입 기간</label>
            <div className="grid grid-cols-2 gap-3">
              <div className="relative">
                <input
                  type="number"
                  min={0}
                  value={insuredYears}
                  onChange={(e) => { setInsuredYears(e.target.value); setCalculated(false); }}
                  placeholder="0"
                  className="w-full px-4 py-3 pr-10 rounded-[var(--r-md)] text-sm text-[var(--text)] border border-[var(--border)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)] transition-all text-right font-semibold"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--text-subtle)] text-xs">년</span>
              </div>
              <div className="relative">
                <input
                  type="number"
                  min={0}
                  max={11}
                  value={insuredMonths}
                  onChange={(e) => { setInsuredMonths(e.target.value); setCalculated(false); }}
                  placeholder="0"
                  className="w-full px-4 py-3 pr-10 rounded-[var(--r-md)] text-sm text-[var(--text)] border border-[var(--border)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)] transition-all text-right font-semibold"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--text-subtle)] text-xs">개월</span>
              </div>
            </div>
            <p className="text-[13px] text-[var(--text-subtle)] mt-1">최소 6개월(180일) 이상이어야 수급 가능</p>
          </div>

          {/* 연령 */}
          <div>
            <label className="block text-xs font-semibold text-[var(--text)] mb-2">이직 당시 연령</label>
            <div className="grid grid-cols-2 gap-2">
              {([
                { v: "under50", label: "만 50세 미만" },
                { v: "over50",  label: "만 50세 이상 / 장애인" },
              ] as const).map(({ v, label }) => (
                <button
                  key={v}
                  onClick={() => { setAge(v); setCalculated(false); }}
                  className={`py-2.5 rounded-[var(--r-md)] text-xs font-semibold border transition-all ${
                    age === v
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"
                      : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:border-[var(--accent-border)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* 1일 소정근로시간 — 하한액 = 최저시급 × 80% × 이 시간 */}
          <div>
            <label className="block text-xs font-semibold text-[var(--text)] mb-2">하루 소정근로시간</label>
            <div className="grid grid-cols-4 gap-2">
              {[8, 7, 6, 5].map((h) => (
                <button
                  key={h}
                  onClick={() => { setDailyHours(h); setCalculated(false); }}
                  className={`py-2.5 rounded-[var(--r-md)] text-xs font-semibold border transition-all ${
                    dailyHours === h
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"
                      : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:border-[var(--accent-border)]"
                  }`}
                >
                  {h}시간{h === 8 ? " (전일제)" : ""}
                </button>
              ))}
            </div>
            <p className="text-[13px] text-[var(--text-subtle)] mt-1">근로계약서의 하루 근무시간. 하한액은 이 시간에 비례해요 (4시간 이하는 4시간으로 계산)</p>
          </div>

          <button
            onClick={() => { if (!canCalc) return; setCalculated(true); track("calc_submit", { calc: "unemployment" }); }}
            disabled={!canCalc}
            className="w-full py-3.5 bg-[var(--accent)] hover:bg-[var(--accent-dark)] disabled:bg-[var(--surface-muted)] disabled:text-[var(--text-subtle)] text-white rounded-[var(--r-md)] font-semibold text-sm transition-colors shadow-xs"
          >
            실업급여 계산하기
          </button>
        </div>

        {/* 결과 */}
        {calculated && result && (
          <div className="mt-4 space-y-3">

            {/* 메인 결과 */}
            <div className="bg-[var(--accent)] rounded-[var(--r-lg)] p-6 text-white">
              <p className="text-white/70 text-xs font-medium mb-1">예상 총 수령액</p>
              <p className="text-3xl font-extrabold mb-1">{fmt(result.totalBenefit)}원</p>
              <p className="text-white/80 text-xs">
                일 {fmt(result.dailyBenefit)}원 × {result.benefitDays}일
              </p>
            </div>

            {/* 상세 */}
            <div className="bg-white rounded-[var(--r-lg)] border border-[var(--border)] shadow-xs p-5 space-y-3">
              <h2 className="text-sm font-bold text-[var(--text)]">상세 내역</h2>
              {[
                { label: "일 평균임금",       value: `${fmt(result.avgDailyWage)}원` },
                { label: "구직급여 일액 (평균임금 × 60%)", value: `${fmt(result.rawDaily)}원` },
                ...(result.isUpper ? [{ label: "상한액 적용", value: `→ ${fmt(DAILY_UPPER)}원/일`, note: true }] : []),
                ...(result.isLower ? [{ label: "하한액 적용", value: `→ ${fmt(result.lowerAdjusted)}원/일`, note: true }] : []),
                { label: "최종 구직급여 일액", value: `${fmt(result.dailyBenefit)}원`, highlight: true },
                { label: "수급 기간",          value: `${result.benefitDays}일` },
                { label: "월 환산 수령액",     value: `${fmt(result.monthlyBenefit)}원` },
              ].map((row) => (
                <div key={row.label} className={`flex justify-between items-center py-1.5 ${row.highlight ? "border-t border-[var(--border)] pt-3" : ""}`}>
                  <span className={`text-sm ${row.note ? "text-[var(--accent)]" : row.highlight ? "font-bold text-[var(--text)]" : "text-[var(--text-muted)]"}`}>
                    {row.label}
                  </span>
                  <span className={`text-sm font-semibold ${row.highlight ? "text-[var(--accent-dark)]" : row.note ? "text-[var(--accent-dark)]" : "text-[var(--text)]"}`}>
                    {row.value}
                  </span>
                </div>
              ))}
            </div>

            {/* 수급일수 표 */}
            <div className="bg-white rounded-[var(--r-lg)] border border-[var(--border)] shadow-xs p-5">
              <h2 className="text-sm font-bold text-[var(--text)] mb-3">수급일수 기준표</h2>
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-[var(--text-muted)]">
                    <th className="text-left py-1.5 font-semibold">피보험기간</th>
                    <th className="text-center py-1.5 font-semibold">50세 미만</th>
                    <th className="text-center py-1.5 font-semibold">50세 이상·장애</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {rules.benefitDays.map(([limit, u, o], i) => {
                    const prev = i === 0 ? "6개월" : `${rules.benefitDays[i - 1][0]}년`;
                    return [limit === null ? `${prev} 이상` : `${prev}~${limit}년 미만`, u, o] as const;
                  }).map(([label, u, o]) => (
                    <tr key={String(label)} className={result.benefitDays === (age === "under50" ? u : o) ? "bg-[var(--accent-soft)]" : ""}>
                      <td className="py-1.5 text-[var(--text-muted)]">{label}</td>
                      <td className={`py-1.5 text-center font-medium ${age === "under50" && result.benefitDays === u ? "text-[var(--accent-dark)] font-bold" : "text-[var(--text-muted)]"}`}>{u}일</td>
                      <td className={`py-1.5 text-center font-medium ${age === "over50"  && result.benefitDays === o ? "text-[var(--accent-dark)] font-bold" : "text-[var(--text-muted)]"}`}>{o}일</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-[var(--r-md)] bg-[var(--accent-soft)] border border-[var(--accent-border)] p-4 text-xs text-[var(--accent-dark)] space-y-1">
              <p className="font-semibold">참고사항</p>
              <p>• 비자발적 이직(권고사직·계약만료 등)에 한해 수급 가능합니다.</p>
              <p>• 자발적 퇴사는 원칙적으로 수급 불가 (정당한 사유 제외).</p>
              <p>• 실제 수급액은 고용센터 심사 결과에 따라 달라질 수 있습니다.</p>
            </div>
            <CalcNextSteps items={nextSteps} calc="unemployment" />
          </div>
        )}

        <div className="mt-6 text-center">
          <a
            href="https://www.work24.go.kr"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs text-[var(--accent-dark)] hover:text-[var(--accent-dark)] font-medium"
          >
            고용24에서 실업급여 모의계산 →
          </a>
        </div>
      </div>
    </div>
  );
}
