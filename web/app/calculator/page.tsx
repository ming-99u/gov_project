"use client";

import { useState } from "react";
import Link from "next/link";
import {
  YEAR,
  BASE_MONTHLY_INCOME,
  HEALTH_INSURANCE_WORKER_RATE,
  LONG_TERM_CARE_RATE,
  PROGRAMS,
  type AgeGroup,
  type SpecialCondition,
  type CalcProgram,
} from "@/lib/calculator-data";

// ── 타입 ──────────────────────────────────────────────────
type IncomeMethod = "direct" | "withholding" | "insurance";

interface UserInput {
  householdSize: number;
  ageGroup: AgeGroup;
  conditions: SpecialCondition[];
}

interface IncomeInput {
  method: IncomeMethod;
  monthlyIncome: number;   // 직접
  annualIncome: number;    // 원천징수
  workerInsurance: number; // 건강보험료 (근로자 부담)
  isEmployee: boolean;     // 직장/지역 구분
}

// ── 카테고리 색상 ─────────────────────────────────────────
const CATEGORY_COLORS: Record<string, string> = {
  출산: "#e91e8c", 육아: "#10b981", 청년: "#3b82f6",
  주거: "#f59e0b", 창업: "#7c3aed", 기타복지: "#64748b",
};

// ── 중위소득 % 계산 ───────────────────────────────────────
function calcRatio(monthlyIncome: number, size: number): number {
  const base = BASE_MONTHLY_INCOME[Math.min(size, 7)];
  return Math.round((monthlyIncome / base) * 100 * 10) / 10;
}

// ── 실제 월 소득 환산 ─────────────────────────────────────
function resolveMonthlyIncome(inc: IncomeInput): number {
  if (inc.method === "direct") return inc.monthlyIncome;
  if (inc.method === "withholding") return Math.round(inc.annualIncome / 12);
  // 건강보험료 역산: 근로자 부담 ÷ 3.545%
  return Math.round(inc.workerInsurance / HEALTH_INSURANCE_WORKER_RATE);
}

// ── 프로그램 매칭 ─────────────────────────────────────────
function matchPrograms(
  ratio: number,
  input: UserInput,
): CalcProgram[] {
  return PROGRAMS.filter((p) => {
    if (p.maxIncomeRatio !== null && ratio > p.maxIncomeRatio) return false;
    if (p.minIncomeRatio !== undefined && ratio < p.minIncomeRatio) return false;
    if (p.ageGroups && !p.ageGroups.includes(input.ageGroup) && !p.ageGroups.includes("all")) return false;
    if (p.requiredConditions) {
      const ok = p.requiredConditions.every((c) => input.conditions.includes(c));
      if (!ok) return false;
    }
    return true;
  });
}

// ── 숫자 포맷 ─────────────────────────────────────────────
const fmt = (n: number) => n.toLocaleString("ko-KR");

// ── 컴포넌트: 진행 표시 ───────────────────────────────────
function StepIndicator({ current }: { current: number }) {
  const steps = ["기본 정보", "소득 확인", "진단 결과"];
  return (
    <div className="flex items-center justify-center gap-0 mb-8">
      {steps.map((label, i) => {
        const idx = i + 1;
        const done = current > idx;
        const active = current === idx;
        return (
          <div key={label} className="flex items-center">
            <div className="flex flex-col items-center">
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-all ${
                  done
                    ? "bg-blue-600 text-white"
                    : active
                    ? "bg-blue-600 text-white ring-4 ring-blue-100"
                    : "bg-slate-100 text-slate-400"
                }`}
              >
                {done ? (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                  </svg>
                ) : (
                  idx
                )}
              </div>
              <span
                className={`text-xs mt-1.5 font-medium ${
                  active ? "text-blue-600" : done ? "text-slate-400" : "text-slate-300"
                }`}
              >
                {label}
              </span>
            </div>
            {i < steps.length - 1 && (
              <div
                className={`w-16 sm:w-24 h-0.5 mx-1 mb-5 transition-all ${
                  current > idx ? "bg-blue-600" : "bg-slate-200"
                }`}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── 메인 ─────────────────────────────────────────────────
export default function CalculatorPage() {
  const [step, setStep] = useState(1);

  // Step 1 state
  const [userInput, setUserInput] = useState<UserInput>({
    householdSize: 1,
    ageGroup: "youth",
    conditions: [],
  });

  // Step 2 state
  const [incomeInput, setIncomeInput] = useState<IncomeInput>({
    method: "direct",
    monthlyIncome: 0,
    annualIncome: 0,
    workerInsurance: 0,
    isEmployee: true,
  });

  // Result state
  const [monthlyIncome, setMonthlyIncome] = useState(0);
  const [ratio, setRatio] = useState(0);
  const [matched, setMatched] = useState<CalcProgram[]>([]);

  // ── 조건 토글 ─────────────────────────────────────────
  const toggleCondition = (c: SpecialCondition) => {
    setUserInput((prev) => ({
      ...prev,
      conditions: prev.conditions.includes(c)
        ? prev.conditions.filter((x) => x !== c)
        : [...prev.conditions, c],
    }));
  };

  // ── 결과 계산 ─────────────────────────────────────────
  const calcResult = () => {
    const income = resolveMonthlyIncome(incomeInput);
    const r = calcRatio(income, userInput.householdSize);
    const programs = matchPrograms(r, userInput);
    setMonthlyIncome(income);
    setRatio(r);
    setMatched(programs);
    setStep(3);
  };

  const base = BASE_MONTHLY_INCOME[Math.min(userInput.householdSize, 7)];

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="max-w-2xl mx-auto px-4 py-10">

        {/* 헤더 */}
        <div className="text-center mb-8">
          <span className="inline-flex items-center gap-1.5 bg-blue-50 text-blue-600 text-xs font-semibold px-3 py-1 rounded-full border border-blue-100 mb-4">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
            {YEAR}년 기준 중위소득 기준
          </span>
          <h1 className="text-2xl font-extrabold text-slate-900 mb-2">
            내 혜택 자격 진단
          </h1>
          <p className="text-slate-500 text-sm">
            소득·가구 정보를 입력하면 받을 수 있는 지원사업을 알려드립니다
          </p>
        </div>

        <StepIndicator current={step} />

        {/* ─────────────────────────────────────────────
            Step 1: 기본 정보
        ───────────────────────────────────────────── */}
        {step === 1 && (
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 space-y-7">

            {/* 가구원 수 */}
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-3">
                가구원 수
              </label>
              <div className="flex gap-2 flex-wrap">
                {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <button
                    key={n}
                    onClick={() => setUserInput((p) => ({ ...p, householdSize: n }))}
                    className={`w-11 h-11 rounded-xl text-sm font-semibold transition-all ${
                      userInput.householdSize === n
                        ? "bg-blue-600 text-white shadow-sm"
                        : "bg-slate-50 text-slate-600 border border-slate-200 hover:border-blue-300"
                    }`}
                  >
                    {n === 7 ? "7+" : n}
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-400 mt-2">
                기준 중위소득 {fmt(base)}원 / 월
              </p>
            </div>

            {/* 연령대 */}
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-3">
                본인 연령대
              </label>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { v: "youth", label: "청년", sub: "만 15~39세" },
                  { v: "middle", label: "중장년", sub: "만 40~64세" },
                  { v: "senior", label: "시니어", sub: "만 65세 이상" },
                ] as const).map(({ v, label, sub }) => (
                  <button
                    key={v}
                    onClick={() => setUserInput((p) => ({ ...p, ageGroup: v }))}
                    className={`py-3 px-2 rounded-xl text-center transition-all border ${
                      userInput.ageGroup === v
                        ? "border-blue-500 bg-blue-50 text-blue-700"
                        : "border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-300"
                    }`}
                  >
                    <div className="font-semibold text-sm">{label}</div>
                    <div className="text-xs opacity-60 mt-0.5">{sub}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* 특수 조건 */}
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1">
                해당되는 조건 <span className="text-slate-400 font-normal">(복수 선택)</span>
              </label>
              <p className="text-xs text-slate-400 mb-3">더 많은 지원사업을 찾아드릴 수 있어요</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {([
                  { v: "noHome",       label: "🏠 무주택" },
                  { v: "pregnant",     label: "👶 임신·출산" },
                  { v: "newlywed",     label: "💍 신혼부부" },
                  { v: "singleParent", label: "🌟 한부모" },
                  { v: "disabled",     label: "♿ 장애" },
                  { v: "student",      label: "🎓 대학(원)생" },
                  { v: "worker",       label: "💼 근로 중" },
                  { v: "startup",      label: "🚀 창업 준비" },
                ] as const).map(({ v, label }) => {
                  const on = userInput.conditions.includes(v);
                  return (
                    <button
                      key={v}
                      onClick={() => toggleCondition(v)}
                      className={`py-2 px-3 rounded-xl text-xs font-medium text-left transition-all border ${
                        on
                          ? "border-blue-500 bg-blue-50 text-blue-700"
                          : "border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-300"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              onClick={() => setStep(2)}
              className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold text-sm transition-colors shadow-sm"
            >
              다음 — 소득 확인 →
            </button>
          </div>
        )}

        {/* ─────────────────────────────────────────────
            Step 2: 소득 확인
        ───────────────────────────────────────────── */}
        {step === 2 && (
          <div className="space-y-4">

            {/* 방법 선택 탭 */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-1.5 flex gap-1">
              {([
                { v: "direct",      label: "💰 월 소득 입력" },
                { v: "withholding", label: "📄 원천징수영수증" },
                { v: "insurance",   label: "🏥 건강보험료" },
              ] as const).map(({ v, label }) => (
                <button
                  key={v}
                  onClick={() => setIncomeInput((p) => ({ ...p, method: v }))}
                  className={`flex-1 py-2 rounded-xl text-xs font-semibold transition-all ${
                    incomeInput.method === v
                      ? "bg-blue-600 text-white shadow-sm"
                      : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* ── 방법 A: 월 소득 직접 입력 ── */}
            {incomeInput.method === "direct" && (
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
                <h3 className="font-semibold text-slate-800 mb-1">월 소득 입력</h3>
                <p className="text-xs text-slate-400 mb-5">
                  세전 총급여 기준 · 비과세 소득(식비 등) 제외
                </p>
                <div className="relative">
                  <input
                    type="number"
                    value={incomeInput.monthlyIncome || ""}
                    onChange={(e) =>
                      setIncomeInput((p) => ({ ...p, monthlyIncome: Number(e.target.value) }))
                    }
                    placeholder="0"
                    className="w-full px-4 py-3 pr-12 rounded-xl text-sm text-slate-800 bg-white border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all text-right text-lg font-semibold"
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 text-sm">원</span>
                </div>
                {incomeInput.monthlyIncome > 0 && (
                  <p className="text-xs text-blue-600 mt-2 text-right font-medium">
                    기준 중위소득 {calcRatio(incomeInput.monthlyIncome, userInput.householdSize)}%
                  </p>
                )}
                <div className="mt-5 p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-500 space-y-1">
                  <p className="font-medium text-slate-600">💡 소득을 모르겠다면?</p>
                  <p>근로소득: 회사에서 받는 세전 월 급여</p>
                  <p>사업소득: 연간 사업소득 ÷ 12</p>
                  <p>혼합: 모든 소득원의 합산 금액</p>
                </div>
              </div>
            )}

            {/* ── 방법 B: 원천징수영수증 ── */}
            {incomeInput.method === "withholding" && (
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
                <h3 className="font-semibold text-slate-800 mb-1">원천징수영수증으로 계산</h3>
                <p className="text-xs text-slate-400 mb-5">
                  가장 정확한 방법 · 연간 총급여를 입력하면 월 소득으로 환산합니다
                </p>

                {/* 발급 가이드 */}
                <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 mb-5">
                  <p className="text-xs font-semibold text-blue-700 mb-2">📄 원천징수영수증 발급 방법</p>
                  <ol className="text-xs text-blue-600 space-y-1.5">
                    <li className="flex gap-2">
                      <span className="font-bold w-4 flex-shrink-0">①</span>
                      홈택스(PC) 또는 손택스(앱) 접속 후 공동·금융인증서 로그인
                    </li>
                    <li className="flex gap-2">
                      <span className="font-bold w-4 flex-shrink-0">②</span>
                      [조회/발급] → [지급명세서] → [근로소득 지급명세서(원천징수영수증)]
                    </li>
                    <li className="flex gap-2">
                      <span className="font-bold w-4 flex-shrink-0">③</span>
                      연도 선택 후 조회 → 아래 <strong>⑱ 총급여</strong> 항목의 금액 확인
                    </li>
                  </ol>
                  <a
                    href="https://www.hometax.go.kr"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 flex items-center justify-center gap-2 w-full py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition-colors"
                  >
                    국세청 홈택스 바로가기 →
                  </a>
                </div>

                {/* 총급여 시각 가이드 */}
                <div className="rounded-xl border border-amber-100 bg-amber-50 p-4 mb-5">
                  <p className="text-xs font-semibold text-amber-700 mb-2">🔍 원천징수영수증에서 이 항목을 찾으세요</p>
                  <div className="bg-white rounded-lg border border-amber-200 p-3 font-mono text-xs text-slate-600 space-y-1">
                    <div className="flex justify-between text-slate-400">
                      <span>⑰ 근 무 처</span><span>○○주식회사</span>
                    </div>
                    <div className="flex justify-between font-bold text-blue-700 bg-blue-50 px-2 py-1 rounded">
                      <span>⑱ 총    급    여</span>
                      <span>42,000,000</span>
                    </div>
                    <div className="flex justify-between text-slate-400">
                      <span>⑲ 근 로 소 득 공 제</span><span>12,750,000</span>
                    </div>
                  </div>
                  <p className="text-xs text-amber-600 mt-2">
                    ↑ <strong>⑱ 총급여</strong> 항목의 금액을 아래에 입력하세요
                  </p>
                </div>

                {/* 입력 */}
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  연간 총급여 (⑱ 항목)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    value={incomeInput.annualIncome || ""}
                    onChange={(e) =>
                      setIncomeInput((p) => ({ ...p, annualIncome: Number(e.target.value) }))
                    }
                    placeholder="0"
                    className="w-full px-4 py-3 pr-12 rounded-xl text-sm text-slate-800 bg-white border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all text-right text-lg font-semibold"
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 text-sm">원</span>
                </div>
                {incomeInput.annualIncome > 0 && (
                  <div className="mt-2 text-right space-y-0.5">
                    <p className="text-xs text-slate-500">
                      월 환산: <span className="font-semibold text-slate-700">{fmt(Math.round(incomeInput.annualIncome / 12))}원</span>
                    </p>
                    <p className="text-xs text-blue-600 font-medium">
                      기준 중위소득 {calcRatio(Math.round(incomeInput.annualIncome / 12), userInput.householdSize)}%
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* ── 방법 C: 건강보험료 ── */}
            {incomeInput.method === "insurance" && (
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
                <h3 className="font-semibold text-slate-800 mb-1">건강보험료로 소득 추정</h3>
                <p className="text-xs text-slate-400 mb-5">
                  많은 지원사업이 건강보험료를 기준으로 사용 · 빠르게 확인 가능
                </p>

                {/* 직장/지역 선택 */}
                <div className="flex gap-2 mb-5">
                  {[
                    { v: true, label: "직장가입자" },
                    { v: false, label: "지역가입자" },
                  ].map(({ v, label }) => (
                    <button
                      key={String(v)}
                      onClick={() => setIncomeInput((p) => ({ ...p, isEmployee: v }))}
                      className={`flex-1 py-2 rounded-xl text-xs font-semibold border transition-all ${
                        incomeInput.isEmployee === v
                          ? "border-blue-500 bg-blue-50 text-blue-700"
                          : "border-slate-200 bg-slate-50 text-slate-500"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* 발급 가이드 */}
                <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4 mb-5">
                  <p className="text-xs font-semibold text-emerald-700 mb-2">🏥 건강보험료 납부확인서 발급 방법</p>
                  <ol className="text-xs text-emerald-600 space-y-1.5">
                    <li className="flex gap-2">
                      <span className="font-bold w-4 flex-shrink-0">①</span>
                      건강보험공단 The 건강보험 앱 또는 홈페이지 접속
                    </li>
                    <li className="flex gap-2">
                      <span className="font-bold w-4 flex-shrink-0">②</span>
                      로그인 → [증명서 발급] → [보험료 납부확인서]
                    </li>
                    <li className="flex gap-2">
                      <span className="font-bold w-4 flex-shrink-0">③</span>
                      {incomeInput.isEmployee
                        ? "직장가입자: '근로자 부담금' 금액 확인"
                        : "지역가입자: 월 보험료 전액 확인"}
                    </li>
                  </ol>
                  <a
                    href="https://www.nhis.or.kr"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 flex items-center justify-center gap-2 w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg transition-colors"
                  >
                    국민건강보험공단 바로가기 →
                  </a>
                </div>

                {/* 입력 */}
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  {incomeInput.isEmployee ? "월 건강보험료 (근로자 부담분)" : "월 건강보험료"}
                </label>
                <div className="relative">
                  <input
                    type="number"
                    value={incomeInput.workerInsurance || ""}
                    onChange={(e) =>
                      setIncomeInput((p) => ({ ...p, workerInsurance: Number(e.target.value) }))
                    }
                    placeholder="0"
                    className="w-full px-4 py-3 pr-12 rounded-xl text-sm text-slate-800 bg-white border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all text-right text-lg font-semibold"
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 text-sm">원</span>
                </div>
                {incomeInput.workerInsurance > 0 && (
                  <div className="mt-2 space-y-0.5 text-right">
                    <p className="text-xs text-slate-500">
                      추정 월 소득:{" "}
                      <span className="font-semibold text-slate-700">
                        {fmt(Math.round(incomeInput.workerInsurance / HEALTH_INSURANCE_WORKER_RATE))}원
                      </span>
                    </p>
                    <p className="text-xs text-blue-600 font-medium">
                      기준 중위소득{" "}
                      {calcRatio(
                        Math.round(incomeInput.workerInsurance / HEALTH_INSURANCE_WORKER_RATE),
                        userInput.householdSize,
                      )}%
                    </p>
                    <p className="text-xs text-slate-400">
                      * 직장가입자 보험료율 {(HEALTH_INSURANCE_WORKER_RATE * 100).toFixed(3)}% 기준 추정값
                    </p>
                  </div>
                )}

                {!incomeInput.isEmployee && (
                  <div className="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-100 text-xs text-amber-700">
                    ⚠️ 지역가입자는 재산·자동차 등이 보험료에 반영되어 소득 추정 오차가 클 수 있습니다.
                    가능하면 <strong>홈택스 종합소득세 신고 금액</strong>을 직접 입력하는 것이 더 정확합니다.
                  </div>
                )}
              </div>
            )}

            {/* 버튼 */}
            <div className="flex gap-3">
              <button
                onClick={() => setStep(1)}
                className="px-5 py-3 rounded-xl text-sm font-medium text-slate-600 border border-slate-200 bg-white hover:bg-slate-50 transition-all"
              >
                ← 이전
              </button>
              <button
                onClick={calcResult}
                disabled={
                  (incomeInput.method === "direct" && incomeInput.monthlyIncome <= 0) ||
                  (incomeInput.method === "withholding" && incomeInput.annualIncome <= 0) ||
                  (incomeInput.method === "insurance" && incomeInput.workerInsurance <= 0)
                }
                className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold text-sm transition-colors shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
              >
                진단 결과 확인 →
              </button>
            </div>
          </div>
        )}

        {/* ─────────────────────────────────────────────
            Step 3: 결과
        ───────────────────────────────────────────── */}
        {step === 3 && (
          <div className="space-y-4">

            {/* 중위소득 게이지 카드 */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <p className="text-xs text-slate-400 mb-1">
                    {userInput.householdSize}인 가구 · 월 {fmt(monthlyIncome)}원
                  </p>
                  <h2 className="text-2xl font-extrabold text-slate-900">
                    기준 중위소득{" "}
                    <span className="text-blue-600">{ratio}%</span>
                  </h2>
                </div>
                <div
                  className="text-3xl font-extrabold px-4 py-2 rounded-2xl"
                  style={{
                    backgroundColor:
                      ratio <= 50
                        ? "#fef2f2"
                        : ratio <= 100
                        ? "#eff6ff"
                        : "#f0fdf4",
                    color:
                      ratio <= 50
                        ? "#dc2626"
                        : ratio <= 100
                        ? "#2563eb"
                        : "#16a34a",
                  }}
                >
                  {ratio <= 50 ? "저소득" : ratio <= 100 ? "중소득" : "중위이상"}
                </div>
              </div>

              {/* 게이지 바 */}
              <div className="relative mb-2">
                <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-1000"
                    style={{
                      width: `${Math.min(ratio, 200) / 2}%`,
                      background:
                        ratio <= 50
                          ? "linear-gradient(90deg, #dc2626, #f87171)"
                          : ratio <= 100
                          ? "linear-gradient(90deg, #2563eb, #60a5fa)"
                          : "linear-gradient(90deg, #16a34a, #4ade80)",
                    }}
                  />
                </div>
                {/* 마커 */}
                {[50, 100, 150].map((m) => (
                  <div
                    key={m}
                    className="absolute top-0 h-3 w-0.5 bg-white"
                    style={{ left: `${m / 2}%` }}
                  />
                ))}
              </div>
              <div className="flex justify-between text-xs text-slate-400">
                <span>0%</span>
                <span>50%</span>
                <span>100%</span>
                <span>150%</span>
                <span>200%</span>
              </div>

              {/* 기준 중위소득 참고 */}
              <div className="mt-4 p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-500">
                <span className="font-medium text-slate-600">{YEAR}년 {userInput.householdSize}인 가구 기준</span>
                <div className="mt-1 space-y-0.5">
                  <div className="flex justify-between">
                    <span>기준 중위소득 100%</span>
                    <span className="font-medium">{fmt(BASE_MONTHLY_INCOME[Math.min(userInput.householdSize, 7)])}원</span>
                  </div>
                  <div className="flex justify-between">
                    <span>내 소득</span>
                    <span className="font-medium text-blue-600">{fmt(monthlyIncome)}원</span>
                  </div>
                </div>
              </div>
            </div>

            {/* 매칭 결과 */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-semibold text-slate-800">
                  받을 수 있는 지원사업
                </h3>
                <span className="text-blue-600 font-bold text-lg">{matched.length}개</span>
              </div>

              {matched.length === 0 ? (
                <div className="text-center py-10">
                  <div className="text-3xl mb-2 opacity-30">🔍</div>
                  <p className="text-slate-500 text-sm">
                    입력하신 조건에 맞는 지원사업이 없습니다
                  </p>
                  <p className="text-slate-400 text-xs mt-1">
                    조건을 변경하거나 전체 목록을 확인해보세요
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {matched.map((p) => {
                    const color = CATEGORY_COLORS[p.category] || "#64748b";
                    return (
                      <a
                        key={p.id}
                        href={p.applyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block border border-slate-100 rounded-xl p-4 hover:border-slate-200 hover:shadow-sm transition-all group"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <span
                                className="text-xs font-semibold px-2 py-0.5 rounded-full flex-shrink-0"
                                style={{
                                  backgroundColor: `${color}15`,
                                  color,
                                  border: `1px solid ${color}25`,
                                }}
                              >
                                {p.category}
                              </span>
                              {p.maxIncomeRatio === null && (
                                <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-600 border border-emerald-100">
                                  소득 무관
                                </span>
                              )}
                            </div>
                            <p className="text-sm font-semibold text-slate-800 group-hover:text-blue-600 transition-colors truncate">
                              {p.name}
                            </p>
                            <p className="text-xs text-slate-400 mt-0.5 truncate">{p.description}</p>
                          </div>
                          <div className="text-right flex-shrink-0">
                            <p className="text-xs font-semibold" style={{ color }}>
                              {p.amount}
                            </p>
                            <span className="text-xs text-slate-300 group-hover:text-blue-400 transition-colors">→</span>
                          </div>
                        </div>
                        {p.note && (
                          <p className="text-xs text-amber-600 mt-2 bg-amber-50 px-2.5 py-1.5 rounded-lg border border-amber-100">
                            ⚠️ {p.note}
                          </p>
                        )}
                      </a>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 추가 안내 */}
            <div className="bg-blue-50 rounded-2xl border border-blue-100 p-5">
              <p className="text-xs font-semibold text-blue-700 mb-2">📋 더 많은 지원사업 찾기</p>
              <p className="text-xs text-blue-600 mb-3 leading-relaxed">
                위 목록은 주요 지원사업의 요약입니다. 실제로는 지역별·기관별로 더 많은 사업이 있어요.
                아래 사이트에서 정밀하게 검색해보세요.
              </p>
              <div className="space-y-2">
                {[
                  { label: "복지로 — 복지서비스 모의계산", url: "https://www.bokjiro.go.kr/ssis-tbu/twatbz/mkclAsis/mkclBnftCalc.do" },
                  { label: "정부24 — 생애주기별 서비스 찾기", url: "https://www.gov.kr/portal/rcvfvrSvc/list" },
                  { label: "복지알리미 — 전체 지원사업 목록", url: "/" },
                ].map(({ label, url }) => (
                  <a
                    key={url}
                    href={url}
                    target={url.startsWith("http") ? "_blank" : undefined}
                    rel={url.startsWith("http") ? "noopener noreferrer" : undefined}
                    className="flex items-center justify-between w-full py-2 px-3 bg-white rounded-xl border border-blue-100 text-xs text-blue-700 font-medium hover:border-blue-300 transition-colors"
                  >
                    {label}
                    <span className="text-blue-400">→</span>
                  </a>
                ))}
              </div>
            </div>

            {/* 다시 진단 */}
            <button
              onClick={() => { setStep(1); setUserInput({ householdSize: 1, ageGroup: "youth", conditions: [] }); setIncomeInput({ method: "direct", monthlyIncome: 0, annualIncome: 0, workerInsurance: 0, isEmployee: true }); }}
              className="w-full py-3 rounded-xl text-sm font-medium text-slate-600 border border-slate-200 bg-white hover:bg-slate-50 transition-all"
            >
              ↺ 다시 진단하기
            </button>
          </div>
        )}

        {/* 하단 안내 */}
        <p className="text-center text-xs text-slate-400 mt-8 leading-relaxed">
          {YEAR}년 기준 중위소득 기준 · 실제 수급 여부는 담당 기관의 심사에 따릅니다<br />
          자격 조건은 지원사업에 따라 다를 수 있으니 반드시 공식 사이트에서 확인하세요
        </p>
      </div>
    </div>
  );
}
