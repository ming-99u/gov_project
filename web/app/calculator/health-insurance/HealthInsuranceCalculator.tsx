"use client";

import { Table, TableBody, TableCell, TableFooter, TableHeader, TableHeaderCell, TableRow } from "@astryxdesign/core/Table";
import { useState, useMemo, useRef, useEffect } from "react";
import Link from "next/link";
import CalcIcon from "@/components/CalcIcon";
import type { CalcNextStep } from "@/lib/detail-blocks";
import CalcNextSteps from "@/components/CalcNextSteps";
import { track } from "@/lib/track";
import { paramMoney } from "@/lib/calc-params";
import { useCalcPrefill } from "@/lib/use-calc-prefill";
import { calcInsurance, type InsuranceRules } from "@/lib/calc-rules";
import { Card } from "@astryxdesign/core/Card";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Banner } from "@astryxdesign/core/Banner";
import { Badge } from "@astryxdesign/core/Badge";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";

// 요율·상한은 lib/calc-rules.ts 한 곳에서 관리한다 — 화면에 쓰는 값은 서버가 DB(calc_rule)에서 읽어 prop 으로 준다.
const fmt  = (n: number) => Math.round(n).toLocaleString("ko-KR");
const fmtP = (r: number) => (r * 100).toFixed(3);

export default function HealthInsuranceCalculator({ rules, nextSteps }: { rules: InsuranceRules; nextSteps: CalcNextStep[] }) {
  const [monthly, setMonthly] = useState("");

  // 주소 파라미터 — ?monthly=300 (300만 원) 또는 ?monthly=3000000 (lib/calc-params.ts)
  useCalcPrefill((p) => {
    const pay = paramMoney(p, "monthly");
    if (pay !== null) setMonthly(pay.toLocaleString("ko-KR"));
  });

  const tracked = useRef(false);
  const result = useMemo(() => {
    const pay = Number((monthly || "0").replace(/,/g, ""));
    if (!pay) return null;

    const r = calcInsurance(pay, rules);
    const { healthWorker, ltWorker, employWorker, pensionWorker, totalWorker } = r;
    // 사업주도 같은 금액을 낸다 (고용보험은 사업주 고용안정·직업능력개발 부담분 0.25~0.85% 제외)
    const totalCompany = healthWorker + ltWorker + employWorker + pensionWorker;

    return {
      pay,
      healthWorker,
      healthCompany: healthWorker,
      ltWorker,
      ltCompany: ltWorker,
      employWorker,
      employCompany: employWorker,
      pensionWorker,
      pensionCompany: pensionWorker,
      totalWorker,
      totalCompany,
      grandTotal: totalWorker + totalCompany,
    };
  }, [monthly, rules]);

  useEffect(() => {
    if (result && !tracked.current) { tracked.current = true; track("calc_submit", { calc: "health-insurance" }); }
  }, [result]);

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
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--r-md)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"><CalcIcon name="health-insurance" className="h-5 w-5" /></div>
              <VStack gap={0.5}>
                <Heading level={1}>{rules.year} 건강보험료 계산기</Heading>
                <Text size="sm" color="secondary">{rules.year}년 요율 기준 · 직장가입자</Text>
              </VStack>
            </HStack>
          </VStack>

          {/* 요율 안내 뱃지 */}
          <HStack gap={2} wrap="wrap">
            {([
              { label: "건강보험", rate: `${fmtP(rules.health / 2)}%`, variant: "red" },
              { label: "장기요양", rate: `${(rules.longTermOfHealth * 100).toFixed(2)}% (건보료 기준)`, variant: "orange" },
              { label: "고용보험", rate: `${(rules.employWorker * 100).toFixed(1)}%`,  variant: "cyan" },
              { label: "국민연금", rate: `${((rules.pension / 2) * 100).toFixed(2)}%`,  variant: "purple" },
            ] as const).map((b) => (
              <Badge key={b.label} variant={b.variant} label={`${b.label} ${b.rate}`} />
            ))}
          </HStack>

          {/* 입력 */}
          <Card elevation="low" padding={5}>
            <TextInput
              label="월 보수 (보수월액, 원)"
              description="세전 월 급여 기준 · 식대 등 비과세 제외한 실질 보수"
              size="lg"
              inputMode="numeric"
              value={monthly}
              onChange={(raw) => {
                const v = raw.replace(/[^0-9]/g, "");
                setMonthly(v ? Number(v).toLocaleString("ko-KR") : "");
              }}
              placeholder="예: 3,000,000"
            />
          </Card>

          {/* 결과 */}
          {result && (
            <VStack gap={3}>

              {/* 본인 부담 합계 */}
              <Card variant="blue" padding={5}>
                <VStack gap={1}>
                  <Text size="sm" color="secondary">월 4대보험 본인 부담 합계</Text>
                  <Text size="3xl" weight="bold">{fmt(result.totalWorker)}원</Text>
                  <Text size="sm" color="secondary">실수령 월급 ≈ {fmt(result.pay - result.totalWorker)}원</Text>
                </VStack>
              </Card>

              {/* 항목별 상세 (근로자 vs 회사) */}
              <Card elevation="low" padding={0} className="overflow-hidden">
                <Table className="w-full text-sm">
                  <TableHeader className="bg-[var(--bg)]">
                    <TableRow>
                      <TableHeaderCell className="text-left px-4 py-3 text-xs font-semibold text-[var(--text-muted)]">항목</TableHeaderCell>
                      <TableHeaderCell className="text-right px-4 py-3 text-xs font-semibold text-[var(--accent)]">근로자 부담</TableHeaderCell>
                      <TableHeaderCell className="text-right px-4 py-3 text-xs font-semibold text-[var(--text-subtle)]">회사 부담</TableHeaderCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-slate-50">
                    {[
                      { label: "건강보험료",   worker: result.healthWorker,  company: result.healthCompany,  color: "#dc2626" },
                      { label: "장기요양보험료", worker: result.ltWorker,      company: result.ltCompany,      color: "#d97706" },
                      { label: "고용보험료",    worker: result.employWorker,  company: result.employCompany,  color: "#0891b2" },
                      { label: "국민연금",      worker: result.pensionWorker, company: result.pensionCompany, color: "#6366f1" },
                    ].map((row) => (
                      <TableRow key={row.label}>
                        <TableCell className="px-4 py-3">
                          <span className="w-2 h-2 rounded-full inline-block mr-2" style={{ backgroundColor: row.color }} />
                          {row.label}
                        </TableCell>
                        <TableCell className="px-4 py-3 text-right font-semibold text-[var(--text)]">{fmt(row.worker)}원</TableCell>
                        <TableCell className="px-4 py-3 text-right text-[var(--text-subtle)]">{fmt(row.company)}원</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter className="bg-[var(--bg)] border-t border-[var(--border)]">
                    <TableRow>
                      <TableCell className="px-4 py-3 font-bold text-[var(--text)]">합계</TableCell>
                      <TableCell className="px-4 py-3 text-right font-extrabold text-[var(--accent-dark)]">{fmt(result.totalWorker)}원</TableCell>
                      <TableCell className="px-4 py-3 text-right font-bold text-[var(--text-muted)]">{fmt(result.totalCompany)}원</TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </Card>

              {/* 연간 환산 */}
              <Card elevation="low" padding={5}>
                <VStack gap={2}>
                  <Heading level={3}>연간 납부 추정액</Heading>
                  <HStack justify="between" gap={3}>
                    <Text size="sm" color="secondary">근로자 연간 부담</Text>
                    <Text size="sm" weight="bold">{fmt(result.totalWorker * 12)}원</Text>
                  </HStack>
                  <HStack justify="between" gap={3}>
                    <Text size="sm" color="secondary">노사 합산 연간</Text>
                    <Text size="sm" weight="semibold" color="secondary">{fmt((result.totalWorker + result.totalCompany) * 12)}원</Text>
                  </HStack>
                </VStack>
              </Card>

              <Banner
                status="info"
                title="참고사항"
                description={
                  <VStack gap={1}>
                    <Text as="p" size="sm" color="inherit">• 식대(월 20만원), 차량유지비 등 비과세 항목은 보수월액에서 제외됩니다.</Text>
                    <Text as="p" size="sm" color="inherit">• 국민연금 기준소득월액: {fmt(rules.pensionFloor / 10000)}만~{fmt(rules.pensionCap / 10000)}만 원 (2026년 7월~2027년 6월). 이 범위를 벗어나면 상·하한으로 계산해요.</Text>
                    <Text as="p" size="sm" color="inherit">• 건강보험 상한 보수월액: 별도 고시 기준 적용</Text>
                  </VStack>
                }
              />
            </VStack>
          )}

          {/* 계산 전(첫 화면)에도 지원사업 링크를 그려 둔다 — JS 없는 크롤러가 읽을 수 있게 */}
          <CalcNextSteps items={nextSteps} calc="health-insurance" ready={!!result} />

          {/* 요율 출처 */}
          <Card variant="muted" padding={4}>
            <VStack gap={1}>
              <Text as="p" size="sm" weight="semibold" color="secondary">{rules.year}년 적용 요율</Text>
              <Text as="p" size="sm" color="secondary">건강보험: {fmtP(rules.health)}% (노사 각 {fmtP(rules.health / 2)}%) | 장기요양: 건강보험료 × {(rules.longTermOfHealth * 100).toFixed(2)}%</Text>
              <Text as="p" size="sm" color="secondary">고용보험: 근로자 0.9% (사업주 0.9% + 고용안정·직업능력개발 0.25~0.85%)</Text>
              <Text as="p" size="sm" color="secondary">국민연금: {(rules.pension * 100).toFixed(1)}% (노사 각 {((rules.pension / 2) * 100).toFixed(2)}%), 기준소득월액 상한 {fmt(rules.pensionCap / 10000)}만 원</Text>
            </VStack>
          </Card>
        </VStack>
      </div>
    </div>
  );
}
