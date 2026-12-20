"use client";

import { DateInput } from "@astryxdesign/core/DateInput";
import { useState, useMemo } from "react";
import Link from "next/link";
import CalcIcon from "@/components/CalcIcon";
import type { CalcNextStep } from "@/lib/detail-blocks";
import CalcNextSteps from "@/components/CalcNextSteps";
import { track } from "@/lib/track";
import { paramDate, paramMoney } from "@/lib/calc-params";
import { useCalcPrefill } from "@/lib/use-calc-prefill";
import { calcSeverancePay, calcSeveranceTax, type CalcRules } from "@/lib/calc-rules";
import { Card } from "@astryxdesign/core/Card";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Button } from "@astryxdesign/core/Button";
import { Banner } from "@astryxdesign/core/Banner";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";

const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");

// 퇴직금·퇴직소득세 계산식은 lib/calc-rules.ts 한 곳에서 관리한다 (근속연수공제는 2023년 이후 퇴직분 기준)
// 화면에 쓰는 기준연도는 서버가 DB(calc_rule)에서 읽어 prop 으로 준다.

export default function SeveranceCalculator({ rules, nextSteps }: { rules: CalcRules["severance"]; nextSteps: CalcNextStep[] }) {
  const [joinDate, setJoinDate]   = useState("");
  const [leaveDate, setLeaveDate] = useState("");
  const [monthly, setMonthly]     = useState("");
  const [bonus, setBonus]         = useState("");     // 연간 상여금
  const [calculated, setCalculated] = useState(false);

  // 주소 파라미터 — ?join=2020-03-01&leave=2026-02-28&monthly=300&bonus=600 (lib/calc-params.ts)
  useCalcPrefill((p) => {
    const join = paramDate(p, "join");
    const leave = paramDate(p, "leave");
    const pay = paramMoney(p, "monthly");
    const annualBonus = paramMoney(p, "bonus");
    if (join !== null) setJoinDate(join);
    if (leave !== null) setLeaveDate(leave);
    if (pay !== null) setMonthly(pay.toLocaleString("ko-KR"));
    if (annualBonus !== null) setBonus(annualBonus.toLocaleString("ko-KR"));
    if (join !== null && leave !== null && pay !== null) setCalculated(true);
  });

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
        <VStack gap={4}>

          {/* 헤더 */}
          <VStack gap={3}>
            <Link href="/calculator" className="inline-flex items-center gap-1 text-sm text-[var(--text-subtle)] hover:text-[var(--text)] transition-colors">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
              계산기 목록
            </Link>
            <HStack gap={3} align="center">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--r-md)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"><CalcIcon name="severance" className="h-5 w-5" /></div>
              <VStack gap={0.5}>
                <Heading level={1}>{rules.year} 퇴직금 계산기</Heading>
                <Text size="sm" color="secondary">{rules.year}년 근로자퇴직급여 보장법·소득세법 기준</Text>
              </VStack>
            </HStack>
          </VStack>

          {/* 입력 카드 */}
          <Card elevation="low" padding={5}>
            <VStack gap={4}>

              {/* 근무 기간 — 좁은 화면에서는 날짜 칸이 넘쳐서 한 줄에 하나씩 */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <DateInput
                    label="입사일"
                    width="100%"
                    placeholder="연도-월-일"
                    value={(joinDate || undefined) as React.ComponentProps<typeof DateInput>["value"]}
                    onChange={(v) => { setJoinDate(v ?? ""); setCalculated(false); }}
                  />
                </div>
                <div>
                  <DateInput
                    label="퇴사일"
                    width="100%"
                    placeholder="연도-월-일"
                    value={(leaveDate || undefined) as React.ComponentProps<typeof DateInput>["value"]}
                    onChange={(v) => { setLeaveDate(v ?? ""); setCalculated(false); }}
                  />
                </div>
              </div>

              {/* 근속 기간 미리보기 */}
              {result && !result.tooShort && (
                <Banner
                  status="info"
                  icon={<span aria-hidden="true">📅</span>}
                  title={`근속 ${result.years}년 ${result.months}개월 ${result.days}일 (총 ${result.totalDays.toLocaleString()}일)`}
                />
              )}
              {result?.tooShort && (
                <Banner status="warning" title="근속 1년 미만은 퇴직금이 발생하지 않습니다" />
              )}

              {/* 월 평균임금 */}
              <TextInput
                label="최근 3개월 월 평균임금 (원)"
                description="기본급 + 수당 포함, 세전 금액"
                size="lg"
                inputMode="numeric"
                value={monthly}
                onChange={(raw) => {
                  const v = raw.replace(/[^0-9]/g, "");
                  setMonthly(v ? Number(v).toLocaleString("ko-KR") : "");
                  setCalculated(false);
                }}
                placeholder="예: 3,000,000"
              />

              {/* 연간 상여금 (선택) */}
              <TextInput
                label="연간 상여금 + 연차수당 (선택, 원)"
                description="퇴직 전 1년 동안 받은 정기 상여·성과급과 연차수당의 합계 — 3/12 이 평균임금에 들어가요 (없으면 비워두세요)"
                size="lg"
                inputMode="numeric"
                value={bonus}
                onChange={(raw) => {
                  const v = raw.replace(/[^0-9]/g, "");
                  setBonus(v ? Number(v).toLocaleString("ko-KR") : "");
                  setCalculated(false);
                }}
                placeholder="예: 6,000,000"
              />

              <Button
                variant="primary"
                size="lg"
                width="100%"
                label="퇴직금 계산하기"
                isDisabled={!canCalc}
                onClick={() => { if (!canCalc) return; setCalculated(true); track("calc_submit", { calc: "severance" }); }}
              />
            </VStack>
          </Card>

          {/* 결과 */}
          {calculated && result && !result.tooShort && (
            <VStack gap={3}>

              {/* 메인 결과 */}
              <Card variant="blue" padding={5}>
                <VStack gap={1}>
                  <Text size="sm" color="secondary">예상 퇴직금</Text>
                  <Text size="3xl" weight="bold">{fmt(result.severance)}원</Text>
                  <Text size="sm" color="secondary">
                    일 평균임금 {fmt(result.avgDailyPay)}원 × 30일 × {result.workYears.toFixed(2)}년
                  </Text>
                </VStack>
              </Card>

              {/* 상세 */}
              <Card elevation="low" padding={5}>
                <VStack gap={2}>
                  <Heading level={2}>상세 내역</Heading>
                  {[
                    { label: "퇴직금 (세전)", value: `${fmt(result.severance)}원` },
                    { label: "퇴직소득세 (지방세 포함, 추정)", value: `- ${fmt(result.tax)}원` },
                    { label: "세후 실수령액", value: `${fmt(result.afterTax)}원`, highlight: true },
                  ].map((row) => (
                    <HStack key={row.label} justify="between" align="center" gap={3} className={row.highlight ? "border-t border-[var(--border)] pt-3" : ""}>
                      <Text size="sm" color={row.highlight ? "primary" : "secondary"} weight={row.highlight ? "bold" : "normal"}>{row.label}</Text>
                      <Text size={row.highlight ? "base" : "sm"} weight="semibold" color={row.highlight ? "accent" : "primary"}>{row.value}</Text>
                    </HStack>
                  ))}
                </VStack>
              </Card>

              {/* 안내 */}
              <Banner
                status="info"
                title="참고사항"
                description={
                  <VStack gap={1}>
                    <Text as="p" size="sm" color="inherit">• 퇴직소득세는 간이 계산이며 실제와 다를 수 있습니다.</Text>
                    <Text as="p" size="sm" color="inherit">• 정확한 금액은 HR 부서 또는 세무사에게 문의하세요.</Text>
                    <Text as="p" size="sm" color="inherit">• 1주 15시간 미만 단기 근로자는 퇴직금이 다를 수 있습니다.</Text>
                  </VStack>
                }
              />
            </VStack>
          )}

          {/* 계산 전(첫 화면)에도 지원사업 링크를 그려 둔다 — JS 없는 크롤러가 읽을 수 있게 */}
          <CalcNextSteps items={nextSteps} calc="severance" ready={calculated} />

          {/* 공식 안내 */}
          <Card variant="muted" padding={4}>
            <VStack gap={1}>
              <Text as="p" size="sm" weight="semibold" color="secondary">계산 공식 (근로기준법)</Text>
              <Text as="p" size="sm" color="secondary">퇴직금 = 평균임금 × 30일 × (근속일수 ÷ 365)</Text>
              <Text as="p" size="sm" color="secondary">평균임금 = (최근 3개월 임금 + 3개월치 상여) ÷ 91일</Text>
            </VStack>
          </Card>
        </VStack>
      </div>
    </div>
  );
}
