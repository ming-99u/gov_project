"use client";

import { Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow } from "@astryxdesign/core/Table";
import { useState, useMemo } from "react";
import Link from "next/link";
import CalcIcon from "@/components/CalcIcon";
import type { CalcNextStep } from "@/lib/detail-blocks";
import CalcNextSteps from "@/components/CalcNextSteps";
import { track } from "@/lib/track";
import { calcUnemployment, unemploymentLower, type UnemploymentRules } from "@/lib/calc-rules";
import { paramEnum, paramInt, paramMoney } from "@/lib/calc-params";
import { useCalcPrefill } from "@/lib/use-calc-prefill";
import { Card } from "@astryxdesign/core/Card";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Button } from "@astryxdesign/core/Button";
import { Banner } from "@astryxdesign/core/Banner";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";

// 법정 수치·계산식은 lib/calc-rules.ts 한 곳에서 관리한다 — 화면에 쓰는 값은 서버가 DB(calc_rule)에서 읽어 prop 으로 준다.
const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");

export default function UnemploymentCalculator({ rules, nextSteps }: { rules: UnemploymentRules; nextSteps: CalcNextStep[] }) {
  const MIN_WAGE_HOURLY = rules.minWageHourly;
  const DAILY_UPPER     = rules.dailyUpper;
  const LOWER_8H        = unemploymentLower(8, rules.minWageHourly, rules.lowerRate);

  const [monthly, setMonthly]       = useState("");
  const [insuredYears, setInsuredYears] = useState("");
  const [insuredMonths, setInsuredMonths] = useState("");
  const [age, setAge]               = useState<"under50" | "over50">("under50");
  const [dailyHours, setDailyHours] = useState(8); // 1일 소정근로시간 — 하한액 계산에 쓴다
  const [calculated, setCalculated] = useState(false);

  // 주소 파라미터 — ?monthly=300&years=3&age=under50 처럼 들어온 링크는 바로 결과까지 보여 준다 (lib/calc-params.ts)
  const AGES = ["under50", "over50"] as const;
  useCalcPrefill((p) => {
    const pay = paramMoney(p, "monthly"); // 300 = 300만 원, 3,000,000 도 같다
    const years = paramInt(p, "years", 0, 50);
    const months = paramInt(p, "months", 0, 11);
    const ageParam = paramEnum(p, "age", AGES);
    const hours = paramInt(p, "hours", 1, 24);
    if (pay === null && years === null && months === null && ageParam === null && hours === null) return;
    const nextYears = years ?? Number(insuredYears || 0);
    const nextMonths = months ?? Number(insuredMonths || 0);
    if (pay !== null) setMonthly(pay.toLocaleString("ko-KR"));
    if (years !== null) setInsuredYears(String(years));
    if (months !== null) setInsuredMonths(String(months));
    if (ageParam !== null) setAge(ageParam);
    if (hours !== null) setDailyHours(Math.min(8, Math.max(4, hours)));
    const ready = (pay !== null || !!monthly) && (nextYears > 0 || nextMonths >= 6);
    if (ready) setCalculated(true);
  });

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
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--r-md)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"><CalcIcon name="unemployment" className="h-5 w-5" /></div>
              <VStack gap={0.5}>
                <Heading level={1}>{rules.year} 실업급여 계산기</Heading>
                <Text size="sm" color="secondary">{rules.year}년 고용보험법 기준 · 최저시급 {fmt(MIN_WAGE_HOURLY)}원 · {LOWER_8H >= DAILY_UPPER ? `하루 ${fmt(LOWER_8H)}원(8시간, 하한액이 상한액보다 커서 하한액 적용)` : `하루 상한 ${fmt(DAILY_UPPER)}원`}</Text>
              </VStack>
            </HStack>
          </VStack>

          {/* 수급 조건 안내 */}
          <Banner
            status="info"
            title="수급 기본 조건 확인"
            description={
              <VStack gap={1}>
                <Text as="p" size="sm" color="inherit">① 이직 전 18개월 중 피보험기간 <strong>180일(약 6개월) 이상</strong></Text>
                <Text as="p" size="sm" color="inherit">② 비자발적 이직 (권고사직·계약만료·폐업 등)</Text>
                <Text as="p" size="sm" color="inherit">③ 재취업 의사와 능력이 있는 상태</Text>
              </VStack>
            }
          />

          {/* 입력 카드 */}
          <Card elevation="low" padding={5}>
            <VStack gap={4}>

              {/* 퇴직 전 월급 */}
              <TextInput
                label="퇴직 전 월 급여 (세전, 원)"
                description="기본급 + 정기 수당 포함"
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

              {/* 고용(피보험) 기간 */}
              <VStack gap={1.5}>
                <Text size="sm" weight="semibold">고용보험 가입 기간</Text>
                <div className="grid grid-cols-2 gap-3">
                  <TextInput
                    label="년"
                    size="lg"
                    inputMode="numeric"
                    value={insuredYears}
                    onChange={(raw) => { setInsuredYears(raw.replace(/[^0-9]/g, "")); setCalculated(false); }}
                    placeholder="0"
                  />
                  <TextInput
                    label="개월"
                    size="lg"
                    inputMode="numeric"
                    value={insuredMonths}
                    onChange={(raw) => { setInsuredMonths(raw.replace(/[^0-9]/g, "")); setCalculated(false); }}
                    placeholder="0"
                  />
                </div>
                <Text size="sm" color="secondary">최소 6개월(180일) 이상이어야 수급 가능</Text>
              </VStack>

              {/* 연령 */}
              <VStack gap={1.5}>
                <Text size="sm" weight="semibold">이직 당시 연령</Text>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {([
                    { v: "under50", label: "만 50세 미만" },
                    { v: "over50",  label: "만 50세 이상 / 장애인" },
                  ] as const).map(({ v, label }) => (
                    <ToggleButton
                      key={v}
                      label={label}
                      size="lg"
                      className="w-full border border-[var(--border)]"
                      isPressed={age === v}
                      onPressedChange={() => { setAge(v); setCalculated(false); }}
                    />
                  ))}
                </div>
              </VStack>

              {/* 1일 소정근로시간 — 하한액 = 최저시급 × 80% × 이 시간 */}
              <VStack gap={1.5}>
                <Text size="sm" weight="semibold">하루 소정근로시간</Text>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[8, 7, 6, 5].map((h) => (
                    <ToggleButton
                      key={h}
                      label={`${h}시간${h === 8 ? " (전일제)" : ""}`}
                      size="lg"
                      className="w-full border border-[var(--border)]"
                      isPressed={dailyHours === h}
                      onPressedChange={() => { setDailyHours(h); setCalculated(false); }}
                    />
                  ))}
                </div>
                <Text size="sm" color="secondary">근로계약서의 하루 근무시간. 하한액은 이 시간에 비례해요 (4시간 이하는 4시간으로 계산)</Text>
              </VStack>

              <Button
                variant="primary"
                size="lg"
                width="100%"
                label="실업급여 계산하기"
                isDisabled={!canCalc}
                onClick={() => { if (!canCalc) return; setCalculated(true); track("calc_submit", { calc: "unemployment" }); }}
              />
            </VStack>
          </Card>

          {/* 결과 */}
          {calculated && result && (
            <VStack gap={3}>

              {/* 메인 결과 */}
              <Card variant="blue" padding={5}>
                <VStack gap={1}>
                  <Text size="sm" color="secondary">예상 총 수령액</Text>
                  <Text size="3xl" weight="bold">{fmt(result.totalBenefit)}원</Text>
                  <Text size="sm" color="secondary">
                    일 {fmt(result.dailyBenefit)}원 × {result.benefitDays}일
                  </Text>
                </VStack>
              </Card>

              {/* 상세 */}
              <Card elevation="low" padding={5}>
                <VStack gap={2}>
                  <Heading level={2}>상세 내역</Heading>
                  {[
                    { label: "일 평균임금",       value: `${fmt(result.avgDailyWage)}원` },
                    { label: "구직급여 일액 (평균임금 × 60%)", value: `${fmt(result.rawDaily)}원` },
                    ...(result.isUpper ? [{ label: "상한액 적용", value: `→ ${fmt(DAILY_UPPER)}원/일`, note: true }] : []),
                    ...(result.isLower ? [{ label: "하한액 적용", value: `→ ${fmt(result.lowerAdjusted)}원/일`, note: true }] : []),
                    { label: "최종 구직급여 일액", value: `${fmt(result.dailyBenefit)}원`, highlight: true },
                    { label: "수급 기간",          value: `${result.benefitDays}일` },
                    { label: "월 환산 수령액",     value: `${fmt(result.monthlyBenefit)}원` },
                  ].map((row: { label: string; value: string; note?: boolean; highlight?: boolean }) => (
                    <HStack key={row.label} justify="between" align="center" gap={3} className={row.highlight ? "border-t border-[var(--border)] pt-3" : ""}>
                      <Text size="sm" color={row.note ? "accent" : row.highlight ? "primary" : "secondary"} weight={row.highlight ? "bold" : "normal"}>{row.label}</Text>
                      <Text size={row.highlight ? "base" : "sm"} weight="semibold" color={row.highlight || row.note ? "accent" : "primary"}>{row.value}</Text>
                    </HStack>
                  ))}
                </VStack>
              </Card>

              {/* 수급일수 표 */}
              <Card elevation="low" padding={5}>
                <VStack gap={3}>
                  <Heading level={2}>수급일수 기준표</Heading>
                  <Table className="w-full text-sm">
                    <TableHeader>
                      <TableRow className="text-[var(--text-muted)]">
                        <TableHeaderCell className="text-left py-1.5 font-semibold">피보험기간</TableHeaderCell>
                        <TableHeaderCell className="text-center py-1.5 font-semibold">50세 미만</TableHeaderCell>
                        <TableHeaderCell className="text-center py-1.5 font-semibold">50세 이상·장애</TableHeaderCell>
                      </TableRow>
                    </TableHeader>
                    <TableBody className="divide-y divide-slate-50">
                      {rules.benefitDays.map(([limit, u, o], i) => {
                        const prev = i === 0 ? "6개월" : `${rules.benefitDays[i - 1][0]}년`;
                        return [limit === null ? `${prev} 이상` : `${prev}~${limit}년 미만`, u, o] as const;
                      }).map(([label, u, o]) => (
                        <TableRow key={String(label)} className={result.benefitDays === (age === "under50" ? u : o) ? "bg-[var(--accent-soft)]" : ""}>
                          <TableCell className="py-1.5 text-[var(--text-muted)]">{label}</TableCell>
                          <TableCell className={`py-1.5 text-center font-medium ${age === "under50" && result.benefitDays === u ? "text-[var(--accent-dark)] font-bold" : "text-[var(--text-muted)]"}`}>{u}일</TableCell>
                          <TableCell className={`py-1.5 text-center font-medium ${age === "over50"  && result.benefitDays === o ? "text-[var(--accent-dark)] font-bold" : "text-[var(--text-muted)]"}`}>{o}일</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </VStack>
              </Card>

              <Banner
                status="info"
                title="참고사항"
                description={
                  <VStack gap={1}>
                    <Text as="p" size="sm" color="inherit">• 비자발적 이직(권고사직·계약만료 등)에 한해 수급 가능합니다.</Text>
                    <Text as="p" size="sm" color="inherit">• 자발적 퇴사는 원칙적으로 수급 불가 (정당한 사유 제외).</Text>
                    <Text as="p" size="sm" color="inherit">• 실제 수급액은 고용센터 심사 결과에 따라 달라질 수 있습니다.</Text>
                  </VStack>
                }
              />
              <CalcNextSteps items={nextSteps} calc="unemployment" />
            </VStack>
          )}

          {/* 계산 전(첫 화면)에도 지원사업 링크를 그려 둔다 — JS 없는 크롤러가 읽을 수 있게 */}
          {!calculated && <CalcNextSteps items={nextSteps} calc="unemployment" ready={false} />}

          <HStack justify="center">
            <Button
              variant="ghost"
              label="고용24에서 실업급여 모의계산 →"
              href="https://www.work24.go.kr"
              target="_blank"
              rel="noopener noreferrer"
            />
          </HStack>
        </VStack>
      </div>
    </div>
  );
}
