"use client";

import { useState, useMemo, useRef, useEffect } from "react";
import Link from "next/link";
import CalcIcon from "@/components/CalcIcon";
import type { CalcNextStep } from "@/lib/detail-blocks";
import CalcNextSteps from "@/components/CalcNextSteps";
import { track } from "@/lib/track";
import { paramEnum, paramInt } from "@/lib/calc-params";
import { useCalcPrefill } from "@/lib/use-calc-prefill";
import type { InsuranceRules } from "@/lib/calc-rules";
import { calcPartTime, type PartTimeDeduction } from "@/lib/calc-pay";
import { Card } from "@astryxdesign/core/Card";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Banner } from "@astryxdesign/core/Banner";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";

// 계산식은 lib/calc-pay.ts. 최저임금은 DB(calc_rule 'unemployment')의 값, 4대 보험 요율은 'health-insurance' 값을 서버가 넘긴다.
const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");
const num = (s: string) => Number((s || "0").replace(/,/g, ""));
const DEDUCTIONS = ["none", "insurance", "freelance"] as const;

export default function WeeklyHolidayPayCalculator({
  minWage,
  year,
  insurance,
  nextSteps,
}: {
  minWage: number;
  year: number;
  insurance: InsuranceRules;
  nextSteps: CalcNextStep[];
}) {
  const [hourly, setHourly] = useState(minWage.toLocaleString("ko-KR"));
  const [days, setDays] = useState("5");
  const [hoursPerDay, setHoursPerDay] = useState("4");
  const [deduction, setDeduction] = useState<PartTimeDeduction>("none");

  // 주소 파라미터 — ?hourly=11000&days=5&hours=4&deduct=freelance
  useCalcPrefill((p) => {
    const h = paramInt(p, "hourly", 1_000, 1_000_000);
    if (h !== null) setHourly(h.toLocaleString("ko-KR"));
    const d = paramInt(p, "days", 1, 7);
    if (d !== null) setDays(String(d));
    const hr = paramInt(p, "hours", 1, 24);
    if (hr !== null) setHoursPerDay(String(hr));
    const de = paramEnum(p, "deduct", DEDUCTIONS);
    if (de !== null) setDeduction(de);
  });

  const tracked = useRef(false);
  const weeklyHours = Math.min(7, num(days)) * Math.min(24, Number(hoursPerDay || 0));
  const result = useMemo(() => {
    const h = num(hourly);
    if (!h || !weeklyHours) return null;
    return calcPartTime({ hourly: h, weeklyHours, deduction }, minWage, insurance);
  }, [hourly, weeklyHours, deduction, minWage, insurance]);

  useEffect(() => {
    if (result && !tracked.current) { tracked.current = true; track("calc_submit", { calc: "weekly-holiday-pay" }); }
  }, [result]);

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="max-w-2xl mx-auto px-4 py-10">
        <VStack gap={4}>
          <VStack gap={3}>
            <Link href="/calculator" className="inline-flex items-center gap-1 text-sm text-[var(--text-subtle)] hover:text-[var(--text)] transition-colors">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
              계산기 목록
            </Link>
            <HStack gap={3} align="center">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--r-md)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"><CalcIcon name="weekly-holiday-pay" className="h-5 w-5" /></div>
              <VStack gap={0.5}>
                <Heading level={1}>{year} 주휴수당·알바 월급 계산기</Heading>
                <Text size="sm" color="secondary">{year}년 최저시급 {fmt(minWage)}원 · 주 15시간 이상이면 주휴수당</Text>
              </VStack>
            </HStack>
          </VStack>

          <Card elevation="low" padding={5}>
            <VStack gap={4}>
              <TextInput label="시급 (원)" description={`${year}년 최저시급은 ${fmt(minWage)}원이에요`} size="lg" inputMode="numeric"
                value={hourly} onChange={(raw) => { const v = raw.replace(/[^0-9]/g, ""); setHourly(v ? Number(v).toLocaleString("ko-KR") : ""); }} placeholder={fmt(minWage)} />
              <div className="grid grid-cols-2 gap-3">
                <TextInput label="1주 근무일" size="lg" inputMode="numeric" value={days}
                  onChange={(raw) => setDays(raw.replace(/[^0-9]/g, "").slice(0, 1))} placeholder="5" />
                <TextInput label="하루 근무시간 (휴게 제외)" size="lg" inputMode="numeric" value={hoursPerDay}
                  onChange={(raw) => setHoursPerDay(raw.replace(/[^0-9]/g, "").slice(0, 2))} placeholder="4" />
              </div>
              <Text size="sm" color="secondary">1주 근무시간 {weeklyHours}시간</Text>
              <VStack gap={1.5}>
                <Text size="sm" weight="semibold">월급에서 떼는 것</Text>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {([
                    { v: "none", label: "떼지 않음" },
                    { v: "insurance", label: "4대 보험" },
                    { v: "freelance", label: "3.3% (사업소득)" },
                  ] as const).map(({ v, label }) => (
                    <ToggleButton key={v} label={label} size="lg" className="w-full border border-[var(--border)]"
                      isPressed={deduction === v} onPressedChange={() => setDeduction(v)} />
                  ))}
                </div>
              </VStack>
            </VStack>
          </Card>

          {result && (
            <VStack gap={3}>
              {result.belowMinWage && (
                <Banner status="warning" title={`시급이 ${year}년 최저임금(${fmt(minWage)}원)보다 적어요`}
                  description="최저임금보다 적게 주기로 한 계약은 그 부분이 무효라 최저임금으로 받을 수 있어요. 고용노동부 상담센터(1350)에 물어볼 수 있어요." />
              )}
              <Card variant="blue" padding={5}>
                <VStack gap={1}>
                  <Text size="sm" color="secondary">한 달 예상 월급 {result.deducted > 0 ? "(공제 후)" : ""}</Text>
                  <Text size="3xl" weight="bold">{fmt(result.monthlyNet)}원</Text>
                  <Text size="sm" color="secondary">
                    {result.eligibleHoliday ? `주휴수당 포함 · 1주 ${fmt(result.weeklyHoliday)}원` : "주 15시간 미만이라 주휴수당이 없어요"}
                  </Text>
                </VStack>
              </Card>

              <Card elevation="low" padding={5}>
                <VStack gap={2}>
                  <Heading level={2}>계산 내역</Heading>
                  {[
                    { label: "1주 근무시간", value: `${result.workHours}시간` },
                    { label: "1주 주휴시간", value: `${Math.round(result.holidayHours * 100) / 100}시간` },
                    { label: "1주 급여 (주휴수당 포함)", value: `${fmt(result.weeklyPay)}원` },
                    { label: "한 달 유급시간 (×4.345주)", value: `${result.monthlyHours}시간` },
                    { label: "한 달 세전 월급", value: `${fmt(result.monthlyGross)}원` },
                    ...(result.deducted > 0 ? [{ label: deduction === "freelance" ? "3.3% 원천징수" : "4대 보험 본인 부담", value: `−${fmt(result.deducted)}원` }] : []),
                  ].map((row) => (
                    <HStack key={row.label} justify="between" gap={3}>
                      <Text size="sm" color="secondary">{row.label}</Text>
                      <Text size="sm" weight="semibold">{row.value}</Text>
                    </HStack>
                  ))}
                </VStack>
              </Card>

              <Banner
                status="info"
                title="알아 두세요"
                description={
                  <VStack gap={1}>
                    {result.overtime > 0 && (
                      <Text as="p" size="sm" color="inherit">• 주 40시간을 넘긴 {result.overtime}시간은 넣지 않았어요. 5명 이상 사업장이면 연장근로수당(시급의 1.5배)을 따로 받아요.</Text>
                    )}
                    <Text as="p" size="sm" color="inherit">• 주휴수당은 그 주에 정한 날을 모두 일하고 다음 주에도 일하기로 돼 있을 때 받아요.</Text>
                    <Text as="p" size="sm" color="inherit">• 한 달은 평균 4.345주로 계산했어요. 달마다 날짜 수가 달라 실제 월급은 조금 다를 수 있어요.</Text>
                    {deduction === "insurance" && (
                      <Text as="p" size="sm" color="inherit">• 4대 보험은 한 달 60시간(주 15시간) 이상 일할 때 가입해요. 국민연금은 기준소득월액 하한(41만 원)으로 계산될 수 있어요.</Text>
                    )}
                  </VStack>
                }
              />
            </VStack>
          )}

          <CalcNextSteps items={nextSteps} calc="weekly-holiday-pay" ready={!!result} />
        </VStack>
      </div>
    </div>
  );
}
