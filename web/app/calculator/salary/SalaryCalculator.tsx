"use client";

import { useState, useMemo, useRef, useEffect } from "react";
import Link from "next/link";
import CalcIcon from "@/components/CalcIcon";
import type { CalcNextStep } from "@/lib/detail-blocks";
import CalcNextSteps from "@/components/CalcNextSteps";
import { track } from "@/lib/track";
import { paramInt, paramMoney } from "@/lib/calc-params";
import { useCalcPrefill } from "@/lib/use-calc-prefill";
import type { InsuranceRules } from "@/lib/calc-rules";
import { calcSalary } from "@/lib/calc-pay";
import { Card } from "@astryxdesign/core/Card";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Banner } from "@astryxdesign/core/Banner";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";

// 계산식은 lib/calc-pay.ts, 4대 보험 요율은 서버가 DB(calc_rule 'health-insurance')에서 읽어 prop 으로 준다.
const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");
const money = (raw: string) => {
  const v = raw.replace(/[^0-9]/g, "");
  return v ? Number(v).toLocaleString("ko-KR") : "";
};
const num = (s: string) => Number((s || "0").replace(/,/g, ""));

export default function SalaryCalculator({ rules, nextSteps }: { rules: InsuranceRules; nextSteps: CalcNextStep[] }) {
  const [annual, setAnnual] = useState("");
  const [nonTaxable, setNonTaxable] = useState("200,000");
  const [dependents, setDependents] = useState("1");
  const [children, setChildren] = useState("0");

  // 주소 파라미터 — ?annual=4000 (4,000만 원) · &meal=20 (식대 20만 원) · &family=3 · &kids=1
  useCalcPrefill((p) => {
    const a = paramMoney(p, "annual");
    if (a !== null) setAnnual(a.toLocaleString("ko-KR"));
    const meal = paramMoney(p, "meal");
    if (meal !== null) setNonTaxable(meal.toLocaleString("ko-KR"));
    const fam = paramInt(p, "family", 1, 11);
    if (fam !== null) setDependents(String(fam));
    const kids = paramInt(p, "kids", 0, 10);
    if (kids !== null) setChildren(String(kids));
  });

  const tracked = useRef(false);
  const result = useMemo(() => {
    const pay = num(annual);
    if (!pay) return null;
    return calcSalary(
      { annualPay: pay, monthlyNonTaxable: num(nonTaxable), dependents: Math.max(1, num(dependents)), children: num(children) },
      rules
    );
  }, [annual, nonTaxable, dependents, children, rules]);

  useEffect(() => {
    if (result && !tracked.current) { tracked.current = true; track("calc_submit", { calc: "salary" }); }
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
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--r-md)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"><CalcIcon name="salary" className="h-5 w-5" /></div>
              <VStack gap={0.5}>
                <Heading level={1}>{rules.year} 연봉 실수령액 계산기</Heading>
                <Text size="sm" color="secondary">{rules.year}년 4대 보험 요율 · 소득세 예상 (국민연금 {(rules.pension * 100).toFixed(1)}%)</Text>
              </VStack>
            </HStack>
          </VStack>

          <Card elevation="low" padding={5}>
            <VStack gap={4}>
              <TextInput label="연봉 (세전, 원)" description="성과급을 빼고 계약서에 적힌 1년 급여" size="lg" inputMode="numeric"
                value={annual} onChange={(raw) => setAnnual(money(raw))} placeholder="예: 40,000,000" />
              <TextInput label="비과세 수당 (월, 원)" description="식대는 월 20만 원까지 비과세예요. 없으면 0" size="lg" inputMode="numeric"
                value={nonTaxable} onChange={(raw) => setNonTaxable(money(raw))} placeholder="200,000" />
              <div className="grid grid-cols-2 gap-3">
                <TextInput label="부양가족 수 (본인 포함)" size="lg" inputMode="numeric" value={dependents}
                  onChange={(raw) => setDependents(raw.replace(/[^0-9]/g, "").slice(0, 2))} placeholder="1" />
                <TextInput label="자녀세액공제 자녀 수" description="대개 만 8~20세 (나이 기준은 해마다 조금씩 달라요)" size="lg" inputMode="numeric" value={children}
                  onChange={(raw) => setChildren(raw.replace(/[^0-9]/g, "").slice(0, 2))} placeholder="0" />
              </div>
            </VStack>
          </Card>

          {result && (
            <VStack gap={3}>
              <Card variant="blue" padding={5}>
                <VStack gap={1}>
                  <Text size="sm" color="secondary">월 예상 실수령액</Text>
                  <Text size="3xl" weight="bold">{fmt(result.monthlyNet)}원</Text>
                  <Text size="sm" color="secondary">연 {fmt(result.annualNet)}원 · 세전 월급의 {(result.ratio * 100).toFixed(1)}%</Text>
                </VStack>
              </Card>

              <Card elevation="low" padding={5}>
                <VStack gap={2}>
                  <Heading level={2}>월급에서 빠지는 돈</Heading>
                  {[
                    { label: "세전 월급", value: result.monthlyGross },
                    { label: "국민연금", value: -result.pension },
                    { label: "건강보험", value: -result.health },
                    { label: "장기요양보험", value: -result.longTerm },
                    { label: "고용보험", value: -result.employ },
                    { label: "소득세 (예상)", value: -result.incomeTax },
                    { label: "지방소득세", value: -result.localTax },
                  ].map((row) => (
                    <HStack key={row.label} justify="between" gap={3}>
                      <Text size="sm" color="secondary">{row.label}</Text>
                      <Text size="sm" weight="semibold">{row.value < 0 ? `−${fmt(-row.value)}` : fmt(row.value)}원</Text>
                    </HStack>
                  ))}
                  <HStack justify="between" gap={3} className="border-t border-[var(--border)] pt-3">
                    <Text size="sm" weight="bold">공제 합계</Text>
                    <Text size="base" weight="bold" color="accent">{fmt(result.deductions)}원</Text>
                  </HStack>
                </VStack>
              </Card>

              <Banner
                status="info"
                title="예상 금액이에요"
                description={
                  <VStack gap={1}>
                    <Text as="p" size="sm" color="inherit">• 소득세는 1년 세금을 계산해 12로 나눈 값이에요. 회사는 국세청 근로소득 간이세액표로 떼기 때문에 매달 몇천 원 다를 수 있고, 차이는 연말정산에서 맞춰져요.</Text>
                    <Text as="p" size="sm" color="inherit">• 고용보험은 0.9%로 계산했어요. 2.0%(근로자 1.0%)로 올리는 정부안은 아직 확정 전이에요.</Text>
                    <Text as="p" size="sm" color="inherit">• 성과급·연장근로수당은 넣지 않았어요. 받은 달에는 세금이 더 빠져요.</Text>
                  </VStack>
                }
              />
            </VStack>
          )}

          <CalcNextSteps items={nextSteps} calc="salary" ready={!!result} />
        </VStack>
      </div>
    </div>
  );
}
