"use client";

import { useState } from "react";
import {
  PROGRAMS,
  type AgeGroup,
  type SpecialCondition,
  type CalcProgram,
} from "@/lib/calculator-data";
import { CATEGORY_COLORS } from "@/lib/constants";
import { track } from "@/lib/track";
import { welfareBaseIncome, type WelfareRules } from "@/lib/calc-rules";
import { paramEnum, paramInt, paramList, paramMoney } from "@/lib/calc-params";
import { useCalcPrefill } from "@/lib/use-calc-prefill";
import type { CalcNextStep } from "@/lib/detail-blocks";
import CalcNextSteps from "@/components/CalcNextSteps";
import { Card } from "@astryxdesign/core/Card";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Button } from "@astryxdesign/core/Button";
import { Banner } from "@astryxdesign/core/Banner";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Badge } from "@astryxdesign/core/Badge";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";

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

// ── 중위소득 % 계산 ───────────────────────────────────────
// 표는 서버가 DB(curated_pages kind='calc_rule', slug='welfare')에서 읽어 넘긴 rules 를 쓴다 —
// DB 가 비었거나 끊겨도 lib/calc-rules.ts 의 기본값(2026년 고시)으로 그대로 계산된다.
function calcRatio(monthlyIncome: number, size: number, rules: WelfareRules): number {
  const base = welfareBaseIncome(rules, size);
  if (!base) return 0;
  return Math.round((monthlyIncome / base) * 100 * 10) / 10;
}

// ── 실제 월 소득 환산 ─────────────────────────────────────
function resolveMonthlyIncome(inc: IncomeInput, rules: WelfareRules): number {
  if (inc.method === "direct") return inc.monthlyIncome;
  if (inc.method === "withholding") return Math.round(inc.annualIncome / 12);
  // 건강보험료 역산: 근로자 부담 ÷ 근로자 부담률(2026년 3.595%)
  return Math.round(inc.workerInsurance / rules.healthInsuranceWorkerRate);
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
                    ? "bg-[var(--accent)] text-white"
                    : active
                    ? "bg-[var(--accent)] text-white ring-4 ring-[var(--accent-border)]"
                    : "bg-[var(--surface-subtle)] text-[var(--text-subtle)]"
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
                  active ? "text-[var(--accent-dark)]" : done ? "text-[var(--text-subtle)]" : "text-[var(--text-subtle)]"
                }`}
              >
                {label}
              </span>
            </div>
            {i < steps.length - 1 && (
              <div
                className={`w-16 sm:w-24 h-0.5 mx-1 mb-5 transition-all ${
                  current > idx ? "bg-[var(--accent)]" : "bg-[var(--surface-muted)]"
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
export default function CalculatorPage({ nextSteps, rules }: { nextSteps: CalcNextStep[]; rules: WelfareRules }) {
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
  // 버튼과 주소 파라미터(?household=3&income=450)가 같은 함수를 쓴다 — 링크로 들어와도 바로 진단 결과가 뜬다.
  const runDiagnosis = (u: UserInput = userInput, inc: IncomeInput = incomeInput) => {
    const income = resolveMonthlyIncome(inc, rules);
    const r = calcRatio(income, u.householdSize, rules);
    const programs = matchPrograms(r, u);
    setUserInput(u);
    setIncomeInput(inc);
    setMonthlyIncome(income);
    setRatio(r);
    setMatched(programs);
    setStep(3);
    track("calc_submit", { calc: "welfare" });
  };

  const calcResult = () => runDiagnosis();

  // 주소 파라미터 — AI 에이전트가 답변에 넣은 링크가 빈 화면으로 열리지 않게 조건을 채운다 (lib/calc-params.ts)
  const AGE_GROUPS = ["youth", "middle", "senior"] as const;
  const CONDITIONS = [
    "noHome", "pregnant", "newlywed", "singleParent", "disabled", "student", "worker", "startup",
  ] as const;
  const METHODS = ["direct", "withholding", "insurance"] as const;
  useCalcPrefill((p) => {
    const household = paramInt(p, "household", 1, 7);
    const age = paramEnum(p, "age", AGE_GROUPS);
    const conditions = paramList(p, "conditions", CONDITIONS);
    const method = paramEnum(p, "method", METHODS);
    const income = paramMoney(p, "income"); // 450 = 450만 원
    const annual = paramMoney(p, "annual");
    const premium = paramMoney(p, "insurance", "won"); // 건강보험료는 원 단위
    const given = household !== null || age !== null || conditions.length > 0 || method !== null || income !== null || annual !== null || premium !== null;
    if (!given) return;
    const nextUser: UserInput = {
      householdSize: household ?? userInput.householdSize,
      ageGroup: age ?? userInput.ageGroup,
      conditions: conditions.length ? conditions : userInput.conditions,
    };
    const nextIncome: IncomeInput = {
      ...incomeInput,
      method: method ?? (annual !== null ? "withholding" : premium !== null ? "insurance" : "direct"),
      monthlyIncome: income ?? incomeInput.monthlyIncome,
      annualIncome: annual ?? incomeInput.annualIncome,
      workerInsurance: premium ?? incomeInput.workerInsurance,
    };
    const hasIncome =
      nextIncome.method === "direct"
        ? nextIncome.monthlyIncome > 0
        : nextIncome.method === "withholding"
          ? nextIncome.annualIncome > 0
          : nextIncome.workerInsurance > 0;
    if (hasIncome) runDiagnosis(nextUser, nextIncome);
    else {
      setUserInput(nextUser);
      setIncomeInput(nextIncome);
    }
  });

  const base = welfareBaseIncome(rules, userInput.householdSize);

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="max-w-2xl mx-auto px-4 py-10">

        {/* 헤더 */}
        <VStack gap={3} align="center" className="mb-8">
          <Badge variant="info" label={`${rules.year}년 기준 중위소득 기준`} />
          <Heading level={1} justify="center">
            {rules.year} 복지 자격 진단
          </Heading>
          <Text size="sm" color="secondary" justify="center">
            소득·가구 정보를 입력하면 받을 수 있는 지원사업을 알려드립니다
          </Text>
        </VStack>

        <StepIndicator current={step} />

        {/* ─────────────────────────────────────────────
            Step 1: 기본 정보
        ───────────────────────────────────────────── */}
        {step === 1 && (
          <Card elevation="low" padding={5}>
            <VStack gap={5}>

              {/* 가구원 수 */}
              <VStack gap={1.5}>
                <Text size="sm" weight="semibold">가구원 수</Text>
                <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                  {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                    <ToggleButton
                      key={n}
                      label={n === 7 ? "7+" : String(n)}
                      size="lg"
                      className="w-full border border-[var(--border)]"
                      isPressed={userInput.householdSize === n}
                      onPressedChange={() => setUserInput((p) => ({ ...p, householdSize: n }))}
                    />
                  ))}
                </div>
                <Text size="sm" color="secondary">
                  기준 중위소득 {fmt(base)}원 / 월
                </Text>
              </VStack>

              {/* 연령대 */}
              <VStack gap={1.5}>
                <Text size="sm" weight="semibold">본인 연령대</Text>
                <SegmentedControl
                  label="본인 연령대"
                  layout="fill"
                  size="lg"
                  value={userInput.ageGroup}
                  onChange={(v) => setUserInput((p) => ({ ...p, ageGroup: v as AgeGroup }))}
                >
                  <SegmentedControlItem value="youth" label="청년" />
                  <SegmentedControlItem value="middle" label="중장년" />
                  <SegmentedControlItem value="senior" label="시니어" />
                </SegmentedControl>
                <Text size="sm" color="secondary">청년 만 15~39세 · 중장년 만 40~64세 · 시니어 만 65세 이상</Text>
              </VStack>

              {/* 특수 조건 */}
              <VStack gap={1.5}>
                <Text size="sm" weight="semibold">
                  해당되는 조건 <Text size="sm" color="secondary" weight="normal">(복수 선택)</Text>
                </Text>
                <Text size="sm" color="secondary">더 많은 지원사업을 찾아드릴 수 있어요</Text>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {([
                    { v: "noHome",       label: "무주택" },
                    { v: "pregnant",     label: "임신·출산" },
                    { v: "newlywed",     label: "신혼부부" },
                    { v: "singleParent", label: "한부모" },
                    { v: "disabled",     label: "장애" },
                    { v: "student",      label: "대학(원)생" },
                    { v: "worker",       label: "근로 중" },
                    { v: "startup",      label: "창업 준비" },
                  ] as const).map(({ v, label }) => (
                    <ToggleButton
                      key={v}
                      label={label}
                      size="lg"
                      className="w-full border border-[var(--border)]"
                      isPressed={userInput.conditions.includes(v)}
                      onPressedChange={() => toggleCondition(v)}
                    />
                  ))}
                </div>
              </VStack>

              <Button
                variant="primary"
                size="lg"
                width="100%"
                label="다음 — 소득 확인 →"
                onClick={() => setStep(2)}
              />
            </VStack>
          </Card>
        )}

        {/* ─────────────────────────────────────────────
            Step 2: 소득 확인
        ───────────────────────────────────────────── */}
        {step === 2 && (
          <VStack gap={4}>

            {/* 방법 선택 탭 */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {([
                { v: "direct",      label: "월 소득 입력" },
                { v: "withholding", label: "원천징수영수증" },
                { v: "insurance",   label: "건강보험료" },
              ] as const).map(({ v, label }) => (
                <ToggleButton
                  key={v}
                  label={label}
                  size="lg"
                  className="w-full border border-[var(--border)]"
                  isPressed={incomeInput.method === v}
                  onPressedChange={() => setIncomeInput((p) => ({ ...p, method: v }))}
                />
              ))}
            </div>

            {/* ── 방법 A: 월 소득 직접 입력 ── */}
            {incomeInput.method === "direct" && (
              <Card elevation="low" padding={5}>
                <VStack gap={4}>
                  <VStack gap={1}>
                    <Heading level={3}>월 소득 입력</Heading>
                    <Text size="sm" color="secondary">
                      세전 총급여 기준 · 비과세 소득(식비 등) 제외
                    </Text>
                  </VStack>
                  <VStack gap={1.5}>
                    <TextInput
                      label="월 소득 (원)"
                      size="lg"
                      inputMode="numeric"
                      value={incomeInput.monthlyIncome ? String(incomeInput.monthlyIncome) : ""}
                      onChange={(raw) =>
                        setIncomeInput((p) => ({ ...p, monthlyIncome: Number(raw.replace(/[^0-9]/g, "")) }))
                      }
                      placeholder="0"
                    />
                    {incomeInput.monthlyIncome > 0 && (
                      <Text size="sm" color="accent" weight="medium" justify="end" display="block">
                        기준 중위소득 {calcRatio(incomeInput.monthlyIncome, userInput.householdSize, rules)}%
                      </Text>
                    )}
                  </VStack>
                  <Card variant="muted" padding={3}>
                    <VStack gap={1}>
                      <Text as="p" size="sm" weight="medium" color="secondary">소득을 모르겠다면?</Text>
                      <Text as="p" size="sm" color="secondary">근로소득: 회사에서 받는 세전 월 급여</Text>
                      <Text as="p" size="sm" color="secondary">사업소득: 연간 사업소득 ÷ 12</Text>
                      <Text as="p" size="sm" color="secondary">혼합: 모든 소득원의 합산 금액</Text>
                    </VStack>
                  </Card>
                </VStack>
              </Card>
            )}

            {/* ── 방법 B: 원천징수영수증 ── */}
            {incomeInput.method === "withholding" && (
              <Card elevation="low" padding={5}>
                <VStack gap={4}>
                  <VStack gap={1}>
                    <Heading level={3}>원천징수영수증으로 계산</Heading>
                    <Text size="sm" color="secondary">
                      가장 정확한 방법 · 연간 총급여를 입력하면 월 소득으로 환산합니다
                    </Text>
                  </VStack>

                  {/* 발급 가이드 */}
                  <Banner
                    status="info"
                    title="원천징수영수증 발급 방법"
                    description={
                      <VStack gap={3}>
                        <ol className="text-sm space-y-1.5">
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
                            <span>연도 선택 후 조회 → 아래 <strong>⑱ 총급여</strong> 항목의 금액 확인</span>
                          </li>
                        </ol>
                        <Button
                          variant="primary"
                          width="100%"
                          label="국세청 홈택스 바로가기 →"
                          href="https://www.hometax.go.kr"
                          target="_blank"
                          rel="noopener noreferrer"
                        />
                      </VStack>
                    }
                  />

                  {/* 총급여 시각 가이드 */}
                  <Banner
                    status="info"
                    title="원천징수영수증에서 이 항목을 찾으세요"
                    description={
                      <VStack gap={2}>
                        <div className="bg-white rounded-lg border border-[var(--accent-border)] p-3 font-mono text-xs text-[var(--text-muted)] space-y-1">
                          <div className="flex justify-between text-[var(--text-subtle)]">
                            <span>⑰ 근 무 처</span><span>○○주식회사</span>
                          </div>
                          <div className="flex justify-between font-bold text-[var(--accent-dark)] bg-[var(--accent-soft)] px-2 py-1 rounded">
                            <span>⑱ 총    급    여</span>
                            <span>42,000,000</span>
                          </div>
                          <div className="flex justify-between text-[var(--text-subtle)]">
                            <span>⑲ 근 로 소 득 공 제</span><span>12,750,000</span>
                          </div>
                        </div>
                        <Text as="p" size="sm" color="inherit">
                          ↑ <strong>⑱ 총급여</strong> 항목의 금액을 아래에 입력하세요
                        </Text>
                      </VStack>
                    }
                  />

                  {/* 입력 */}
                  <VStack gap={1.5}>
                    <TextInput
                      label="연간 총급여 (⑱ 항목, 원)"
                      size="lg"
                      inputMode="numeric"
                      value={incomeInput.annualIncome ? String(incomeInput.annualIncome) : ""}
                      onChange={(raw) =>
                        setIncomeInput((p) => ({ ...p, annualIncome: Number(raw.replace(/[^0-9]/g, "")) }))
                      }
                      placeholder="0"
                    />
                    {incomeInput.annualIncome > 0 && (
                      <VStack gap={0.5} align="end">
                        <Text size="sm" color="secondary">
                          월 환산: <Text size="sm" weight="semibold" color="primary">{fmt(Math.round(incomeInput.annualIncome / 12))}원</Text>
                        </Text>
                        <Text size="sm" color="accent" weight="medium">
                          기준 중위소득 {calcRatio(Math.round(incomeInput.annualIncome / 12), userInput.householdSize, rules)}%
                        </Text>
                      </VStack>
                    )}
                  </VStack>
                </VStack>
              </Card>
            )}

            {/* ── 방법 C: 건강보험료 ── */}
            {incomeInput.method === "insurance" && (
              <Card elevation="low" padding={5}>
                <VStack gap={4}>
                  <VStack gap={1}>
                    <Heading level={3}>건강보험료로 소득 추정</Heading>
                    <Text size="sm" color="secondary">
                      많은 지원사업이 건강보험료를 기준으로 사용 · 빠르게 확인 가능
                    </Text>
                  </VStack>

                  {/* 직장/지역 선택 */}
                  <SegmentedControl
                    label="건강보험 가입 유형"
                    layout="fill"
                    size="lg"
                    value={incomeInput.isEmployee ? "employee" : "regional"}
                    onChange={(v) => setIncomeInput((p) => ({ ...p, isEmployee: v === "employee" }))}
                  >
                    <SegmentedControlItem value="employee" label="직장가입자" />
                    <SegmentedControlItem value="regional" label="지역가입자" />
                  </SegmentedControl>

                  {/* 발급 가이드 */}
                  <Banner
                    status="info"
                    title="건강보험료 납부확인서 발급 방법"
                    description={
                      <VStack gap={3}>
                        <ol className="text-sm space-y-1.5">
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
                        <Button
                          variant="primary"
                          width="100%"
                          label="국민건강보험공단 바로가기 →"
                          href="https://www.nhis.or.kr"
                          target="_blank"
                          rel="noopener noreferrer"
                        />
                      </VStack>
                    }
                  />

                  {/* 입력 */}
                  <VStack gap={1.5}>
                    <TextInput
                      label={incomeInput.isEmployee ? "월 건강보험료 (근로자 부담분, 원)" : "월 건강보험료 (원)"}
                      size="lg"
                      inputMode="numeric"
                      value={incomeInput.workerInsurance ? String(incomeInput.workerInsurance) : ""}
                      onChange={(raw) =>
                        setIncomeInput((p) => ({ ...p, workerInsurance: Number(raw.replace(/[^0-9]/g, "")) }))
                      }
                      placeholder="0"
                    />
                    {incomeInput.workerInsurance > 0 && (
                      <VStack gap={0.5} align="end">
                        <Text size="sm" color="secondary">
                          추정 월 소득:{" "}
                          <Text size="sm" weight="semibold" color="primary">
                            {fmt(Math.round(incomeInput.workerInsurance / rules.healthInsuranceWorkerRate))}원
                          </Text>
                        </Text>
                        <Text size="sm" color="accent" weight="medium">
                          기준 중위소득{" "}
                          {calcRatio(
                            Math.round(incomeInput.workerInsurance / rules.healthInsuranceWorkerRate),
                            userInput.householdSize,
                            rules,
                          )}%
                        </Text>
                        <Text size="sm" color="secondary">
                          * 직장가입자 보험료율 {(rules.healthInsuranceWorkerRate * 100).toFixed(3)}% 기준 추정값
                        </Text>
                      </VStack>
                    )}
                  </VStack>

                  {!incomeInput.isEmployee && (
                    <Banner
                      status="warning"
                      title={
                        <>
                          지역가입자는 재산·자동차 등이 보험료에 반영되어 소득 추정 오차가 클 수 있습니다.
                          가능하면 <strong>홈택스 종합소득세 신고 금액</strong>을 직접 입력하는 것이 더 정확합니다.
                        </>
                      }
                    />
                  )}
                </VStack>
              </Card>
            )}

            {/* 버튼 */}
            <HStack gap={3}>
              <Button variant="secondary" size="lg" label="← 이전" onClick={() => setStep(1)} />
              <Button
                variant="primary"
                size="lg"
                className="flex-1"
                label="진단 결과 확인 →"
                onClick={calcResult}
                isDisabled={
                  (incomeInput.method === "direct" && incomeInput.monthlyIncome <= 0) ||
                  (incomeInput.method === "withholding" && incomeInput.annualIncome <= 0) ||
                  (incomeInput.method === "insurance" && incomeInput.workerInsurance <= 0)
                }
              />
            </HStack>
          </VStack>
        )}

        {/* ─────────────────────────────────────────────
            Step 3: 결과
        ───────────────────────────────────────────── */}
        {step === 3 && (
          <VStack gap={4}>

            {/* 중위소득 게이지 카드 */}
            <Card elevation="low" padding={5}>
              <HStack justify="between" align="start" gap={3} className="mb-4">
                <VStack gap={1}>
                  <Text size="sm" color="secondary">
                    {userInput.householdSize}인 가구 · 월 {fmt(monthlyIncome)}원
                  </Text>
                  <Heading level={2}>
                    기준 중위소득{" "}
                    <span className="text-[var(--accent-dark)]">{ratio}%</span>
                  </Heading>
                </VStack>
                {/* 소득 구간 표시 — 구간별 색이 정해져 있어 손으로 만든 상자를 그대로 둔다 */}
                <div
                  className="text-3xl font-extrabold px-4 py-2 rounded-[var(--r-lg)] shrink-0"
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
              </HStack>

              {/* 게이지 바 */}
              <div className="relative mb-2">
                <div className="h-3 bg-[var(--surface-subtle)] rounded-full overflow-hidden">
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
              <div className="flex justify-between text-xs text-[var(--text-subtle)]">
                <span>0%</span>
                <span>50%</span>
                <span>100%</span>
                <span>150%</span>
                <span>200%</span>
              </div>

              {/* 기준 중위소득 참고 */}
              <Card variant="muted" padding={3} className="mt-4">
                <VStack gap={1}>
                  <Text size="sm" weight="medium" color="secondary">{rules.year}년 {userInput.householdSize}인 가구 기준</Text>
                  <HStack justify="between" gap={3}>
                    <Text size="sm" color="secondary">기준 중위소득 100%</Text>
                    <Text size="sm" weight="medium" color="secondary">{fmt(base)}원</Text>
                  </HStack>
                  <HStack justify="between" gap={3}>
                    <Text size="sm" color="secondary">내 소득</Text>
                    <Text size="sm" weight="medium" color="accent">{fmt(monthlyIncome)}원</Text>
                  </HStack>
                </VStack>
              </Card>
            </Card>

            {/* 매칭 결과 */}
            <Card elevation="low" padding={5}>
              <HStack justify="between" align="center" gap={3} className="mb-4">
                <Heading level={3}>
                  받을 수 있는 지원사업
                </Heading>
                <Text size="lg" weight="bold" color="accent">{matched.length}개</Text>
              </HStack>

              {matched.length === 0 ? (
                <VStack gap={1} align="center" paddingBlock={8}>
                  <div className="text-3xl mb-2 opacity-30">🔍</div>
                  <Text size="sm" color="secondary" justify="center">
                    입력하신 조건에 맞는 지원사업이 없습니다
                  </Text>
                  <Text size="sm" color="secondary" justify="center">
                    조건을 변경하거나 전체 목록을 확인해보세요
                  </Text>
                </VStack>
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
                        className="block border border-[var(--border)] rounded-[var(--r-md)] p-4 hover:border-[var(--border)] hover:shadow-xs transition-all group"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              {/* 분류 색은 CATEGORY_COLORS 의 값이라 Badge 변형으로 못 옮긴다 */}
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
                              {p.maxIncomeRatio === null && <Badge variant="info" label="소득 무관" />}
                            </div>
                            <p className="text-sm font-semibold text-[var(--text)] group-hover:text-[var(--accent-dark)] transition-colors truncate">
                              {p.name}
                            </p>
                            <p className="text-xs text-[var(--text-subtle)] mt-0.5 truncate">{p.description}</p>
                          </div>
                          <div className="text-right flex-shrink-0">
                            <p className="text-xs font-semibold" style={{ color }}>
                              {p.amount}
                            </p>
                            <span className="text-xs text-[var(--text-subtle)] group-hover:text-[var(--accent)] transition-colors">→</span>
                          </div>
                        </div>
                        {p.note && (
                          <p className="text-xs text-[var(--accent-dark)] mt-2 bg-[var(--accent-soft)] px-2.5 py-1.5 rounded-lg border border-[var(--accent-border)]">
                            ⚠️ {p.note}
                          </p>
                        )}
                      </a>
                    );
                  })}
                </div>
              )}
            </Card>

            {/* 추가 안내 */}
            <Banner
              status="info"
              title="더 많은 지원사업 찾기"
              description={
                <VStack gap={3}>
                  <Text as="p" size="sm" color="inherit">
                    위 목록은 주요 지원사업의 요약입니다. 실제로는 지역별·기관별로 더 많은 사업이 있어요.
                    아래 사이트에서 정밀하게 검색해보세요.
                  </Text>
                  <VStack gap={2}>
                    {[
                      { label: "복지로 — 복지서비스 모의계산", url: "https://www.bokjiro.go.kr/ssis-tbu/twatbz/mkclAsis/mkclBnftCalc.do" },
                      { label: "정부24 — 생애주기별 서비스 찾기", url: "https://www.gov.kr/portal/rcvfvrSvc/list" },
                      { label: "복지모아 — 전체 지원사업 목록", url: "/" },
                    ].map(({ label, url }) => (
                      <Button
                        key={url}
                        variant="secondary"
                        width="100%"
                        label={`${label} →`}
                        href={url}
                        target={url.startsWith("http") ? "_blank" : undefined}
                        rel={url.startsWith("http") ? "noopener noreferrer" : undefined}
                      />
                    ))}
                  </VStack>
                </VStack>
              }
            />

            {/* 진단 결과 아래 — 지금 접수 중인 지원사업·준비서류로 이어 준다 (lib/calc-next-steps.ts) */}
            <CalcNextSteps items={nextSteps} calc="welfare" />

            {/* 다시 진단 */}
            <Button
              variant="secondary"
              size="lg"
              width="100%"
              label="↺ 다시 진단하기"
              onClick={() => { setStep(1); setUserInput({ householdSize: 1, ageGroup: "youth", conditions: [] }); setIncomeInput({ method: "direct", monthlyIncome: 0, annualIncome: 0, workerInsurance: 0, isEmployee: true }); }}
            />
          </VStack>
        )}

        {/* 첫 화면(진단 전)에도 지원사업 링크를 그려 둔다 — JS 없는 크롤러가 읽을 수 있게 */}
        {step !== 3 && (
          <div className="mt-4">
            <CalcNextSteps items={nextSteps} calc="welfare" ready={false} />
          </div>
        )}

        {/* 하단 안내 */}
        <Text as="p" size="sm" color="secondary" justify="center" display="block">
          <span className="block mt-8">
            {rules.year}년 기준 중위소득 기준 · 실제 수급 여부는 담당 기관의 심사에 따릅니다<br />
            자격 조건은 지원사업에 따라 다를 수 있으니 반드시 공식 사이트에서 확인하세요
          </span>
        </Text>
      </div>
    </div>
  );
}
