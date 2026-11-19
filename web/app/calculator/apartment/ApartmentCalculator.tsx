"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import CalcIcon from "@/components/CalcIcon";
import type { CalcNextStep } from "@/lib/detail-blocks";
import CalcNextSteps from "@/components/CalcNextSteps";

// ── 무주택 기간 점수 (최대 32점) ──────────────────────────
function getNoHomePt(years: number, isUnder30Unmarried: boolean): number {
  if (isUnder30Unmarried) return 0;
  if (years < 1)  return 2;
  const pts = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32];
  const idx = Math.min(Math.floor(years), 15);
  return pts[idx];
}

// ── 부양가족 수 점수 (최대 35점) ──────────────────────────
function getDependentPt(count: number): number {
  return Math.min(count + 1, 6) * 5;
}

// ── 청약통장 가입기간 점수 (최대 17점) ────────────────────
function getSavingPt(years: number): number {
  if (years < 0.5) return 1;
  if (years < 1)   return 2;
  return Math.min(Math.floor(years) + 2, 17);
}

// ── 점수 등급 ─────────────────────────────────────────────
function getGrade(score: number): { label: string; color: string; desc: string } {
  if (score >= 70) return { label: "매우 높음", color: "#059669", desc: "서울 주요 단지도 도전 가능한 수준입니다" };
  if (score >= 55) return { label: "높음",     color: "#0891b2", desc: "수도권 중·대형 단지 당첨 가능성이 있습니다" };
  if (score >= 40) return { label: "보통",     color: "#d97706", desc: "지방 또는 비인기 지역 도전을 추천합니다" };
  return            { label: "낮음",     color: "#dc2626", desc: "가점을 더 쌓은 후 청약을 고려해보세요" };
}

export default function ApartmentCalculator({ nextSteps }: { nextSteps: CalcNextStep[] }) {
  // 무주택
  const [noHomeYears,  setNoHomeYears]  = useState("");
  const [isUnder30,    setIsUnder30]    = useState(false);
  // 부양가족
  const [dependents,   setDependents]   = useState(0);
  // 청약통장
  const [savingYears,  setSavingYears]  = useState("");
  const [savingMonths, setSavingMonths] = useState("");


  const touched = noHomeYears !== "" || savingYears !== "" || savingMonths !== "" || dependents > 0 || isUnder30;

  const result = useMemo(() => {
    const nhYears  = Number(noHomeYears  || 0);
    const svYears  = Number(savingYears  || 0) + Number(savingMonths || 0) / 12;

    const noHomePt   = getNoHomePt(nhYears, isUnder30);
    const dependentPt = getDependentPt(dependents);
    const savingPt   = getSavingPt(svYears);
    const total      = noHomePt + dependentPt + savingPt;
    const grade      = getGrade(total);

    return { noHomePt, dependentPt, savingPt, total, grade };
  }, [noHomeYears, isUnder30, dependents, savingYears, savingMonths]);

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
            <div className="flex h-10 w-10 items-center justify-center rounded-[var(--r-md)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"><CalcIcon name="apartment" className="h-5 w-5" /></div>
            <div>
              <h1 className="text-xl font-extrabold text-[var(--text)]">청약 가점 계산기</h1>
              <p className="text-xs text-[var(--text-subtle)]">가점제 84점 만점 기준</p>
            </div>
          </div>
        </div>

        {/* 실시간 결과 미리보기 */}
        <div
          className="rounded-[var(--r-lg)] p-5 mb-4 text-white transition-all"
          style={{ background: `linear-gradient(135deg, ${result.grade.color}, ${result.grade.color}cc)` }}
        >
          <div className="flex items-end justify-between">
            <div>
              <p className="text-white/70 text-xs mb-1">내 청약 가점</p>
              <p className="text-4xl font-extrabold">{result.total}<span className="text-xl font-semibold text-white/60"> / 84점</span></p>
            </div>
            <span className="text-sm font-bold bg-white/20 px-3 py-1.5 rounded-full">{result.grade.label}</span>
          </div>
          <p className="text-white/80 text-xs mt-2">{result.grade.desc}</p>
          {/* 항목별 소계 */}
          <div className="flex gap-4 mt-3 pt-3 border-t border-white/20 text-xs">
            <span className="text-white/70">무주택 <strong className="text-white">{result.noHomePt}점</strong></span>
            <span className="text-white/70">부양가족 <strong className="text-white">{result.dependentPt}점</strong></span>
            <span className="text-white/70">청약통장 <strong className="text-white">{result.savingPt}점</strong></span>
          </div>
        </div>

        {/* 입력 카드 */}
        <div className="bg-white rounded-[var(--r-lg)] border border-[var(--border)] shadow-xs p-6 space-y-6">

          {/* 무주택 기간 */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-[var(--text)]">
                무주택 기간 <span className="text-[var(--text-subtle)] font-normal">(최대 32점)</span>
              </label>
              <span className="text-sm font-bold text-[var(--accent-dark)]">{result.noHomePt}점</span>
            </div>
            <div className="flex items-center gap-2 mb-3">
              <label className="flex items-center gap-2 text-xs text-[var(--text-muted)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isUnder30}
                  onChange={(e) => setIsUnder30(e.target.checked)}
                  className="w-4 h-4 rounded border-[var(--border-strong)] text-[var(--accent-dark)]"
                />
                만 30세 미만 미혼
                <span className="text-[var(--text-subtle)]">(0점 고정)</span>
              </label>
            </div>
            {!isUnder30 && (
              <div className="relative">
                <input
                  type="number"
                  min={0}
                  max={15}
                  value={noHomeYears}
                  onChange={(e) => setNoHomeYears(e.target.value)}
                  placeholder="0"
                  className="w-full px-4 py-3 pr-10 rounded-[var(--r-md)] text-sm text-[var(--text)] border border-[var(--border)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)] transition-all text-right font-semibold"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--text-subtle)] text-xs">년</span>
              </div>
            )}
            <p className="text-[13px] text-[var(--text-subtle)] mt-1.5">만 30세 이상 또는 혼인한 경우 무주택 기간이 인정됩니다</p>
          </div>

          {/* 부양가족 수 */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <label className="text-xs font-semibold text-[var(--text)]">
                부양가족 수 <span className="text-[var(--text-subtle)] font-normal">(최대 35점)</span>
              </label>
              <span className="text-sm font-bold text-[var(--accent-dark)]">{result.dependentPt}점</span>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setDependents(Math.max(0, dependents - 1))}
                className="w-10 h-10 rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] font-bold text-lg hover:border-[var(--accent)] transition-colors"
              >−</button>
              <div className="flex-1 text-center">
                <span className="text-2xl font-extrabold text-[var(--text)]">{dependents}</span>
                <span className="text-sm text-[var(--text-subtle)] ml-1">명</span>
              </div>
              <button
                onClick={() => setDependents(Math.min(6, dependents + 1))}
                className="w-10 h-10 rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] font-bold text-lg hover:border-[var(--accent)] transition-colors"
              >+</button>
            </div>
            <p className="text-[13px] text-[var(--text-subtle)] mt-2">배우자·직계존비속 중 주민등록표 등본에 등재된 세대원 (본인 제외)</p>
            {/* 가점표 미니 */}
            <div className="mt-2 grid grid-cols-7 gap-1">
              {[0,1,2,3,4,5,6].map((n) => (
                <div
                  key={n}
                  className={`text-center py-1.5 rounded-lg text-xs transition-all ${
                    dependents === n ? "bg-[var(--accent-soft)] text-[var(--accent-dark)] font-bold border border-[var(--accent-border)]" : "bg-[var(--bg)] text-[var(--text-muted)]"
                  }`}
                >
                  <div className="font-semibold">{n}명</div>
                  <div className="text-[13px]">{getDependentPt(n)}pt</div>
                </div>
              ))}
            </div>
          </div>

          {/* 청약통장 가입기간 */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-[var(--text)]">
                청약통장 가입기간 <span className="text-[var(--text-subtle)] font-normal">(최대 17점)</span>
              </label>
              <span className="text-sm font-bold text-[var(--accent-dark)]">{result.savingPt}점</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="relative">
                <input
                  type="number"
                  min={0}
                  value={savingYears}
                  onChange={(e) => setSavingYears(e.target.value)}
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
                  value={savingMonths}
                  onChange={(e) => setSavingMonths(e.target.value)}
                  placeholder="0"
                  className="w-full px-4 py-3 pr-10 rounded-[var(--r-md)] text-sm text-[var(--text)] border border-[var(--border)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)] transition-all text-right font-semibold"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--text-subtle)] text-xs">개월</span>
              </div>
            </div>
          </div>
        </div>

        {/* 점수 상세 카드 */}
        <div className="mt-4 bg-white rounded-[var(--r-lg)] border border-[var(--border)] shadow-xs p-5">
          <h2 className="text-sm font-bold text-[var(--text)] mb-3">항목별 점수</h2>
          {[
            { label: "무주택 기간",       score: result.noHomePt,    max: 32, color: "#059669" },
            { label: "부양가족 수",       score: result.dependentPt, max: 35, color: "#0891b2" },
            { label: "청약통장 가입기간", score: result.savingPt,    max: 17, color: "#d97706" },
          ].map((item) => (
            <div key={item.label} className="mb-3">
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[var(--text-muted)]">{item.label}</span>
                <span className="font-bold" style={{ color: item.color }}>{item.score} / {item.max}점</span>
              </div>
              <div className="h-2 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${(item.score / item.max) * 100}%`, backgroundColor: item.color }}
                />
              </div>
            </div>
          ))}
          <div className="flex justify-between text-sm font-bold border-t border-[var(--border)] pt-3 mt-2">
            <span className="text-[var(--text)]">합계</span>
            <span style={{ color: result.grade.color }}>{result.total} / 84점</span>
          </div>
        </div>

        {/* 지역별 당첨 커트라인 참고 */}
        <div className="mt-4 bg-white rounded-[var(--r-lg)] border border-[var(--border)] shadow-xs p-5">
          <h2 className="text-sm font-bold text-[var(--text)] mb-3">지역별 평균 당첨 커트라인 (참고)</h2>
          <div className="space-y-2 text-xs">
            {[
              { region: "서울 강남·서초·송파", range: "65~75점", color: "#dc2626" },
              { region: "서울 기타",           range: "55~68점", color: "#d97706" },
              { region: "경기·인천",           range: "45~60점", color: "#059669" },
              { region: "지방 광역시",          range: "35~55점", color: "#0891b2" },
              { region: "지방 기타",            range: "20~45점", color: "#6366f1" },
            ].map((row) => (
              <div key={row.region} className="flex justify-between items-center py-1.5 border-b border-[var(--border)] last:border-0">
                <span className="text-[var(--text-muted)]">{row.region}</span>
                <span className="font-semibold" style={{ color: row.color }}>{row.range}</span>
              </div>
            ))}
          </div>
          <p className="text-[13px] text-[var(--text-subtle)] mt-2">※ 단지·면적·시기에 따라 크게 달라질 수 있습니다</p>
        </div>

        {/* 결과 아래 — 방금 점수 조건으로 확인해 볼 만한 지원사업·준비서류 (lib/calc-next-steps.ts) */}
        {touched && <CalcNextSteps items={nextSteps} calc="apartment" />}

        <div className="mt-6 text-center">
          <a
            href="https://www.applyhome.co.kr"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs text-[var(--accent-dark)] hover:text-[var(--accent-dark)] font-medium"
          >
            청약홈에서 실제 공고 확인 →
          </a>
        </div>
      </div>
    </div>
  );
}
