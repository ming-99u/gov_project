"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import CalcIcon from "@/components/CalcIcon";

// ── 2025년 육아휴직 급여 기준 ─────────────────────────────
// 부모 모두 육아휴직 사용 시 '6+6 부모육아휴직제' 상한 별도
const STANDARD = [
  { period: "1 ~ 3개월",  rate: 1.0, upper: 2_500_000, lower: 700_000 },
  { period: "4 ~ 6개월",  rate: 1.0, upper: 2_000_000, lower: 700_000 },
  { period: "7 ~ 12개월", rate: 0.8, upper: 1_600_000, lower: 700_000 },
];

// 6+6 부모육아휴직제 (부모 각각 첫 6개월)
const BOTH_PARENTS = [
  { period: "1개월",  rate: 1.0, upper: 2_000_000, lower: 700_000 },
  { period: "2개월",  rate: 1.0, upper: 2_500_000, lower: 700_000 },
  { period: "3개월",  rate: 1.0, upper: 3_000_000, lower: 700_000 },
  { period: "4개월",  rate: 1.0, upper: 3_500_000, lower: 700_000 },
  { period: "5개월",  rate: 1.0, upper: 4_000_000, lower: 700_000 },
  { period: "6개월",  rate: 1.0, upper: 4_500_000, lower: 700_000 },
];

const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");

export default function ParentalLeavePage() {
  const [monthly, setMonthly]   = useState("");
  const [isBoth,  setIsBoth]    = useState(false);  // 6+6 부모육아휴직제
  const [months,  setMonths]    = useState(12);

  const result = useMemo(() => {
    const pay = Number((monthly || "0").replace(/,/g, ""));
    if (!pay) return null;

    if (isBoth) {
      // 6+6 제도: 최대 6개월
      const m = Math.min(months, 6);
      const rows = BOTH_PARENTS.slice(0, m).map((seg) => {
        const raw   = pay * seg.rate;
        const benefit = Math.min(seg.upper, Math.max(seg.lower, raw));
        return { ...seg, raw, benefit };
      });
      const total = rows.reduce((s, r) => s + r.benefit, 0);
      return { rows, total, isBoth: true };
    } else {
      // 일반 육아휴직 (최대 12개월)
      const m = Math.min(months, 12);
      const schedule = [
        ...Array(Math.min(m, 3)).fill(STANDARD[0]),
        ...Array(Math.max(0, Math.min(m, 6) - 3)).fill(STANDARD[1]),
        ...Array(Math.max(0, m - 6)).fill(STANDARD[2]),
      ];
      const rows = schedule.map((seg, i) => {
        const raw     = pay * seg.rate;
        const benefit = Math.min(seg.upper, Math.max(seg.lower, raw));
        return { month: i + 1, ...seg, raw, benefit };
      });
      const total = rows.reduce((s, r) => s + r.benefit, 0);
      // 구간별 요약
      const summary = STANDARD.map((seg, i) => {
        const cnt = i === 0 ? Math.min(m, 3) : i === 1 ? Math.max(0, Math.min(m, 6) - 3) : Math.max(0, m - 6);
        const raw     = pay * seg.rate;
        const benefit = Math.min(seg.upper, Math.max(seg.lower, raw));
        return { ...seg, cnt, benefit };
      }).filter((s) => s.cnt > 0);
      return { rows, summary, total, isBoth: false };
    }
  }, [monthly, isBoth, months]);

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
            <div className="flex h-10 w-10 items-center justify-center rounded-[var(--r-md)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"><CalcIcon name="parental-leave" className="h-5 w-5" /></div>
            <div>
              <h1 className="text-xl font-extrabold text-[var(--text)]">육아휴직 급여 계산기</h1>
              <p className="text-xs text-[var(--text-subtle)]">2025년 고용보험법 기준</p>
            </div>
          </div>
        </div>

        {/* 입력 카드 */}
        <div className="bg-white rounded-[var(--r-lg)] border border-[var(--border)] shadow-sm p-6 space-y-5">

          {/* 통상임금 */}
          <div>
            <label className="block text-xs font-semibold text-[var(--text)] mb-1">월 통상임금</label>
            <p className="text-[11px] text-[var(--text-subtle)] mb-2">기본급 + 정기적·일률적 수당 (초과근무 제외)</p>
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
                className="w-full px-4 py-3 pr-10 rounded-[var(--r-md)] text-sm text-[var(--text)] border border-[var(--border)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)] transition-all text-right text-lg font-semibold"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--text-subtle)] text-xs">원</span>
            </div>
          </div>

          {/* 6+6 부모육아휴직제 */}
          <div>
            <label className="block text-xs font-semibold text-[var(--text)] mb-2">휴직 유형</label>
            <div className="grid grid-cols-2 gap-2">
              {([
                { v: false, label: "일반 육아휴직",    sub: "최대 12개월" },
                { v: true,  label: "6+6 부모육아휴직", sub: "부모 모두 사용 시" },
              ] as const).map(({ v, label, sub }) => (
                <button
                  key={String(v)}
                  onClick={() => { setIsBoth(v); setMonths(v ? 6 : 12); }}
                  className={`py-3 rounded-[var(--r-md)] text-center text-xs font-semibold border transition-all ${
                    isBoth === v
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"
                      : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:border-[var(--accent-border)]"
                  }`}
                >
                  <div>{label}</div>
                  <div className="text-[10px] font-normal mt-0.5 opacity-70">{sub}</div>
                </button>
              ))}
            </div>
          </div>

          {/* 사용 기간 슬라이더 */}
          <div>
            <div className="flex justify-between mb-2">
              <label className="text-xs font-semibold text-[var(--text)]">육아휴직 사용 기간</label>
              <span className="text-sm font-bold text-[var(--accent-dark)]">{months}개월</span>
            </div>
            <input
              type="range"
              min={1}
              max={isBoth ? 6 : 12}
              value={months}
              onChange={(e) => setMonths(Number(e.target.value))}
              className="w-full accent-amber-500"
            />
            <div className="flex justify-between text-[10px] text-[var(--text-subtle)] mt-1">
              <span>1개월</span>
              <span>{isBoth ? 6 : 12}개월</span>
            </div>
          </div>
        </div>

        {/* 결과 */}
        {result && (
          <div className="mt-4 space-y-3">

            {/* 총 수령액 */}
            <div className="bg-[var(--accent-soft)]0 rounded-[var(--r-lg)] p-6 text-white">
              <p className="text-[var(--accent-soft)] text-xs mb-1">예상 총 수령액 ({months}개월)</p>
              <p className="text-3xl font-extrabold">{fmt(result.total)}원</p>
              <p className="text-[var(--accent-border)] text-xs mt-1">월 평균 {fmt(result.total / months)}원</p>
            </div>

            {/* 구간별 상세 */}
            <div className="bg-white rounded-[var(--r-lg)] border border-[var(--border)] shadow-sm p-5">
              <h2 className="text-sm font-bold text-[var(--text)] mb-3">
                {isBoth ? "월별 급여 내역 (6+6 제도)" : "구간별 급여"}
              </h2>

              {isBoth ? (
                <div className="space-y-2">
                  {result.rows.map((row, i) => (
                    <div key={i} className="flex justify-between items-center py-2 border-b border-[var(--border)] last:border-0">
                      <div>
                        <span className="text-sm text-[var(--text)] font-medium">{row.period}</span>
                        <span className="text-xs text-[var(--text-subtle)] ml-2">상한 {fmt(row.upper)}원</span>
                      </div>
                      <span className="text-sm font-bold text-[var(--accent-dark)]">{fmt(row.benefit)}원</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-3">
                  {result.summary?.map((seg) => (
                    <div key={seg.period} className="rounded-[var(--r-md)] bg-[var(--bg)] border border-[var(--border)] p-3">
                      <div className="flex justify-between items-start">
                        <div>
                          <p className="text-xs font-semibold text-[var(--text)]">{seg.period}</p>
                          <p className="text-[11px] text-[var(--text-subtle)] mt-0.5">
                            통상임금 {Math.round(seg.rate * 100)}% · 상한 {fmt(seg.upper)}원 · 하한 {fmt(seg.lower)}원
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold text-[var(--accent-dark)]">{fmt(seg.benefit)}원/월</p>
                          <p className="text-[11px] text-[var(--text-subtle)]">{seg.cnt}개월 × = {fmt(seg.benefit * seg.cnt)}원</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 6+6 안내 */}
            {!isBoth && (
              <div className="bg-[var(--accent-soft)] border border-[var(--accent-border)] rounded-[var(--r-lg)] p-4 text-xs text-[var(--accent-dark)]">
                <p className="font-semibold mb-1">6+6 부모육아휴직제란?</p>
                <p>부모 모두 육아휴직 사용 시, 각각의 첫 6개월 동안 최대 <strong>월 450만원</strong>까지 급여를 지원합니다.</p>
                <button
                  onClick={() => { setIsBoth(true); setMonths(6); }}
                  className="mt-2 text-[var(--accent-dark)] font-semibold underline"
                >
                  6+6 제도로 계산해보기 →
                </button>
              </div>
            )}

            <div className="rounded-[var(--r-md)] bg-[var(--bg)] border border-[var(--border)] p-4 text-xs text-[var(--text-muted)] space-y-1">
              <p className="font-semibold text-[var(--text-muted)]">수급 조건</p>
              <p>• 육아휴직 개시일 전 피보험기간 180일 이상</p>
              <p>• 만 8세 이하 또는 초등학교 2학년 이하 자녀</p>
              <p>• 회사 규모와 관계없이 신청 가능 (2024년부터)</p>
            </div>
          </div>
        )}

        <div className="mt-6 text-center">
          <a
            href="https://www.ei.go.kr"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs text-[var(--accent-dark)] hover:text-[var(--accent-dark)] font-medium"
          >
            고용보험 공식 사이트에서 확인 →
          </a>
        </div>
      </div>
    </div>
  );
}
