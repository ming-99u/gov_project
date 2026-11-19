"use client";

import { useState, useMemo, useRef, useEffect } from "react";
import Link from "next/link";
import CalcIcon from "@/components/CalcIcon";
import type { CalcNextStep } from "@/lib/detail-blocks";
import CalcNextSteps from "@/components/CalcNextSteps";
import { track } from "@/lib/track";
import { calcParentalLeave, type ParentalLeaveRules } from "@/lib/calc-rules";

// 상·하한과 지급률은 lib/calc-rules.ts 한 곳에서 관리한다 — 화면에 쓰는 값은 서버가 DB(calc_rule)에서 읽어 prop 으로 준다.
const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");

export default function ParentalLeaveCalculator({ rules, nextSteps }: { rules: ParentalLeaveRules; nextSteps: CalcNextStep[] }) {
  const { maxMonths, maxMonthsExtended } = rules;
  const [monthly, setMonthly]   = useState("");
  const [isBoth,  setIsBoth]    = useState(false);  // 6+6 부모육아휴직제
  const [months,  setMonths]    = useState(12);

  const tracked = useRef(false);
  const result = useMemo(() => {
    const pay = Number((monthly || "0").replace(/,/g, ""));
    if (!pay) return null;

    const { rows, total } = calcParentalLeave(pay, months, isBoth, rules);
    // 같은 구간(지급률·상한)이 이어지는 달을 묶어서 보여 준다
    const summary: { period: string; rate: number; upper: number; lower: number; cnt: number; benefit: number; from: number }[] = [];
    for (const r of rows) {
      const last = summary[summary.length - 1];
      if (last && last.period === r.period && last.benefit === r.benefit) last.cnt += 1;
      else summary.push({ period: r.period, rate: r.rate, upper: r.upper, lower: r.lower, cnt: 1, benefit: r.benefit, from: r.month });
    }
    return { rows, summary, total, isBoth };
  }, [monthly, isBoth, months, rules]);

  useEffect(() => {
    if (result && !tracked.current) { tracked.current = true; track("calc_submit", { calc: "parental-leave" }); }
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
            <div className="flex h-10 w-10 items-center justify-center rounded-[var(--r-md)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"><CalcIcon name="parental-leave" className="h-5 w-5" /></div>
            <div>
              <h1 className="text-xl font-extrabold text-[var(--text)]">육아휴직 급여 계산기</h1>
              <p className="text-xs text-[var(--text-subtle)]">{rules.year}년 고용보험법 기준</p>
            </div>
          </div>
        </div>

        {/* 입력 카드 */}
        <div className="bg-white rounded-[var(--r-lg)] border border-[var(--border)] shadow-xs p-6 space-y-5">

          {/* 통상임금 */}
          <div>
            <label className="block text-xs font-semibold text-[var(--text)] mb-1">월 통상임금</label>
            <p className="text-[13px] text-[var(--text-subtle)] mb-2">기본급 + 정기적·일률적 수당 (초과근무 제외)</p>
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
                { v: false, label: "일반 육아휴직",    sub: `최대 ${maxMonths}개월(조건 충족 시 ${maxMonthsExtended}개월)` },
                { v: true,  label: "6+6 부모육아휴직", sub: "생후 18개월 이내 · 부모 모두 사용" },
              ] as const).map(({ v, label, sub }) => (
                <button
                  key={String(v)}
                  onClick={() => setIsBoth(v)}
                  className={`py-3 rounded-[var(--r-md)] text-center text-xs font-semibold border transition-all ${
                    isBoth === v
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"
                      : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:border-[var(--accent-border)]"
                  }`}
                >
                  <div>{label}</div>
                  <div className="text-[13px] font-normal mt-0.5 opacity-70">{sub}</div>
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
              max={maxMonthsExtended}
              value={months}
              onChange={(e) => setMonths(Number(e.target.value))}
              className="w-full accent-amber-500"
            />
            <div className="flex justify-between text-[13px] text-[var(--text-subtle)] mt-1">
              <span>1개월</span>
              <span>{maxMonthsExtended}개월</span>
            </div>
            {months > maxMonths && (
              <p className="mt-1.5 text-[13px] text-[var(--text-subtle)]">
                13~18개월은 부모가 각각 3개월 이상 육아휴직을 쓰거나, 한부모·중증 장애아동 부모일 때 쓸 수 있어요.
              </p>
            )}
          </div>
        </div>

        {/* 결과 */}
        {result && (
          <div className="mt-4 space-y-3">

            {/* 총 수령액 */}
            <div className="bg-[var(--accent-soft)]0 rounded-[var(--r-lg)] p-6 text-white">
              <p className="text-[var(--accent-soft)] text-xs mb-1">예상 총 수령액 ({months}개월)</p>
              <p className="text-3xl font-extrabold">{fmt(result.total)}원</p>
              <p className="text-[var(--accent-border)] text-xs mt-1">월 평균 {fmt(result.total / Math.max(1, result.rows.length))}원</p>
            </div>

            {/* 구간별 상세 */}
            <div className="bg-white rounded-[var(--r-lg)] border border-[var(--border)] shadow-xs p-5">
              <h2 className="text-sm font-bold text-[var(--text)] mb-3">
                {isBoth ? "월별 급여 내역 (6+6 제도, 7개월째부터 일반 기준)" : "구간별 급여"}
              </h2>

              {isBoth ? (
                <div className="space-y-2">
                  {result.rows.map((row, i) => (
                    <div key={i} className="flex justify-between items-center py-2 border-b border-[var(--border)] last:border-0">
                      <div>
                        <span className="text-sm text-[var(--text)] font-medium">{row.month}개월</span>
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
                          <p className="text-xs font-semibold text-[var(--text)]">{seg.cnt > 1 ? `${seg.from}~${seg.from + seg.cnt - 1}개월` : `${seg.from}개월`}</p>
                          <p className="text-[13px] text-[var(--text-subtle)] mt-0.5">
                            통상임금 {Math.round(seg.rate * 100)}% · 상한 {fmt(seg.upper)}원 · 하한 {fmt(seg.lower)}원
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold text-[var(--accent-dark)]">{fmt(seg.benefit)}원/월</p>
                          <p className="text-[13px] text-[var(--text-subtle)]">{seg.cnt}개월 × {fmt(seg.benefit)}원 = {fmt(seg.benefit * seg.cnt)}원</p>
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
                <p>생후 18개월 이내 자녀를 둔 부모가 모두 육아휴직을 쓰면, 각자의 첫 6개월 상한이 월 {fmt(rules.both[0].upper / 10000)}만 원부터 <strong>{fmt(rules.both[5].upper / 10000)}만 원</strong>까지 한 달에 50만 원씩 올라가요.</p>
                <button
                  onClick={() => setIsBoth(true)}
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
              <p>• 휴직 기간 중 매달 전액 지급 (2025년부터 복직 후 25% 사후지급 폐지)</p>
            </div>
            <CalcNextSteps items={nextSteps} calc="parental-leave" />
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
