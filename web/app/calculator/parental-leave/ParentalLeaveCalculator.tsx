"use client";

import { Slider } from "@astryxdesign/core/Slider";
import { useState, useMemo, useRef, useEffect } from "react";
import { Card } from "@astryxdesign/core/Card";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Button } from "@astryxdesign/core/Button";
import { Banner } from "@astryxdesign/core/Banner";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import CalcIcon from "@/components/CalcIcon";
import type { CalcNextStep } from "@/lib/detail-blocks";
import CalcNextSteps from "@/components/CalcNextSteps";
import { track } from "@/lib/track";
import { calcParentalLeave, type ParentalLeaveRules } from "@/lib/calc-rules";
import { paramBool, paramInt, paramMoney } from "@/lib/calc-params";
import { useCalcPrefill } from "@/lib/use-calc-prefill";

// 상·하한과 지급률은 lib/calc-rules.ts 한 곳에서 관리한다 — 화면에 쓰는 값은 서버가 DB(calc_rule)에서 읽어 prop 으로 준다.
const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");

export default function ParentalLeaveCalculator({ rules, nextSteps }: { rules: ParentalLeaveRules; nextSteps: CalcNextStep[] }) {
  const { maxMonths, maxMonthsExtended } = rules;
  const [monthly, setMonthly]   = useState("");
  const [isBoth,  setIsBoth]    = useState(false);  // 6+6 부모육아휴직제
  const [months,  setMonths]    = useState(12);

  // 주소 파라미터 — ?monthly=300&months=6&both=1 (lib/calc-params.ts). 금액은 원·만 원 모두 읽는다
  useCalcPrefill((p) => {
    const pay = paramMoney(p, "monthly");
    const both = paramBool(p, "both");
    const m = paramInt(p, "months", 1, maxMonthsExtended);
    if (pay !== null) setMonthly(pay.toLocaleString("ko-KR"));
    if (both !== null) setIsBoth(both);
    if (m !== null) setMonths(m);
  });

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
      <div className="mx-auto max-w-2xl px-4 py-10">

        {/* 헤더 */}
        <VStack gap={3} align="start" className="mb-6">
          <Button
            variant="ghost"
            size="sm"
            href="/calculator"
            label="계산기 목록"
            icon={
              <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            }
          />
          <HStack gap={3} align="center">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--r-md)] bg-[var(--accent-soft)] text-[var(--accent-dark)]">
              <CalcIcon name="parental-leave" className="h-5 w-5" />
            </div>
            <VStack gap={0.5}>
              <Heading level={1}>{rules.year} 육아휴직 급여 계산기</Heading>
              <Text as="p" size="sm" color="secondary">
                {rules.year}년 고용보험법 기준
              </Text>
            </VStack>
          </HStack>
        </VStack>

        {/* 입력 카드 */}
        <Card elevation="low" padding={5}>
          <VStack gap={5}>

            {/* 통상임금 */}
            <TextInput
              label="월 통상임금 (원)"
              description="기본급 + 정기적·일률적 수당 (초과근무 제외)"
              inputMode="numeric"
              value={monthly}
              onChange={(raw) => {
                const v = raw.replace(/[^0-9]/g, "");
                setMonthly(v ? Number(v).toLocaleString("ko-KR") : "");
              }}
              placeholder="예: 3,000,000"
            />

            {/* 6+6 부모육아휴직제 */}
            <VStack gap={2}>
              <Text as="p" size="sm" weight="semibold">휴직 유형</Text>
              <SegmentedControl
                label="휴직 유형"
                layout="fill"
                value={String(isBoth)}
                onChange={(v) => setIsBoth(v === "true")}
              >
                <SegmentedControlItem value="false" label="일반 육아휴직" />
                <SegmentedControlItem value="true" label="6+6 부모육아휴직" />
              </SegmentedControl>
              <div className="grid grid-cols-2 gap-2 text-center">
                <Text size="sm" color="secondary" justify="center">최대 {maxMonths}개월(조건 충족 시 {maxMonthsExtended}개월)</Text>
                <Text size="sm" color="secondary" justify="center">생후 18개월 이내 · 부모 모두 사용</Text>
              </div>
            </VStack>

            {/* 사용 기간 슬라이더 */}
            <VStack gap={1}>
              <HStack justify="between" align="center">
                <Text size="sm" weight="semibold">육아휴직 사용 기간</Text>
                <Text weight="bold" color="accent">{months}개월</Text>
              </HStack>
              <Slider label="육아휴직 사용 기간" isLabelHidden valueDisplay="none" min={1} max={maxMonthsExtended} value={months} onChange={(v: number | [number, number]) => setMonths(v as number)} width="100%" />
              <HStack justify="between">
                <Text size="sm" color="secondary">1개월</Text>
                <Text size="sm" color="secondary">{maxMonthsExtended}개월</Text>
              </HStack>
              {months > maxMonths && (
                <Text as="p" size="sm" color="secondary">
                  13~18개월은 부모가 각각 3개월 이상 육아휴직을 쓰거나, 한부모·중증 장애아동 부모일 때 쓸 수 있어요.
                </Text>
              )}
            </VStack>
          </VStack>
        </Card>

        {/* 결과 */}
        {result && (
          <VStack gap={3} className="mt-4">

            {/* 총 수령액 */}
            <Card variant="blue" padding={5}>
              <VStack gap={1}>
                <Text as="p" size="sm" color="secondary">예상 총 수령액 ({months}개월)</Text>
                <Text as="p" size="3xl" weight="bold" color="accent">{fmt(result.total)}원</Text>
                <Text as="p" size="sm">월 평균 {fmt(result.total / Math.max(1, result.rows.length))}원</Text>
              </VStack>
            </Card>

            {/* 구간별 상세 */}
            <Card elevation="low" padding={5}>
              <VStack gap={3}>
                <Heading level={2}>
                  {isBoth ? "월별 급여 내역 (6+6 제도, 7개월째부터 일반 기준)" : "구간별 급여"}
                </Heading>

                {isBoth ? (
                  <div className="divide-y divide-[var(--border)]">
                    {result.rows.map((row, i) => (
                      <HStack key={i} justify="between" align="center" className="py-2">
                        <HStack gap={2} align="center">
                          <Text size="sm" weight="medium">{row.month}개월</Text>
                          <Text size="sm" color="secondary">상한 {fmt(row.upper)}원</Text>
                        </HStack>
                        <Text size="sm" weight="bold" color="accent">{fmt(row.benefit)}원</Text>
                      </HStack>
                    ))}
                  </div>
                ) : (
                  result.summary?.map((seg) => (
                    <Card key={seg.period} variant="muted" padding={3}>
                      <HStack justify="between" align="start" gap={3}>
                        <VStack gap={0.5}>
                          <Text as="p" size="sm" weight="semibold">{seg.cnt > 1 ? `${seg.from}~${seg.from + seg.cnt - 1}개월` : `${seg.from}개월`}</Text>
                          <Text as="p" size="sm" color="secondary">
                            통상임금 {Math.round(seg.rate * 100)}% · 상한 {fmt(seg.upper)}원 · 하한 {fmt(seg.lower)}원
                          </Text>
                        </VStack>
                        <VStack gap={0.5} align="end">
                          <Text as="p" size="sm" weight="bold" color="accent" justify="end">{fmt(seg.benefit)}원/월</Text>
                          <Text as="p" size="sm" color="secondary" justify="end">{seg.cnt}개월 × {fmt(seg.benefit)}원 = {fmt(seg.benefit * seg.cnt)}원</Text>
                        </VStack>
                      </HStack>
                    </Card>
                  ))
                )}
              </VStack>
            </Card>

            {/* 6+6 안내 */}
            {!isBoth && (
              <Banner status="info" title="6+6 부모육아휴직제란?" collapsible={false}>
                <VStack gap={2} align="start">
                  <Text as="p" size="sm">생후 18개월 이내 자녀를 둔 부모가 모두 육아휴직을 쓰면, 각자의 첫 6개월 상한이 월 {fmt(rules.both[0].upper / 10000)}만 원부터 <strong>{fmt(rules.both[5].upper / 10000)}만 원</strong>까지 한 달에 50만 원씩 올라가요.</Text>
                  <Button size="sm" label="6+6 제도로 계산해보기 →" onClick={() => setIsBoth(true)} />
                </VStack>
              </Banner>
            )}

            <Banner status="info" title="수급 조건" collapsible={false}>
              <VStack gap={1}>
                <Text as="p" size="sm">• 육아휴직 개시일 전 피보험기간 180일 이상</Text>
                <Text as="p" size="sm">• 만 8세 이하 또는 초등학교 2학년 이하 자녀</Text>
                <Text as="p" size="sm">• 휴직 기간 중 매달 전액 지급 (2025년부터 복직 후 25% 사후지급 폐지)</Text>
              </VStack>
            </Banner>
          </VStack>
        )}

        {/* 계산 전(첫 화면)에도 지원사업 링크를 그려 둔다 — JS 없는 크롤러가 읽을 수 있게 */}
        <div className="mt-4">
          <CalcNextSteps items={nextSteps} calc="parental-leave" ready={!!result} />
        </div>

        <div className="mt-6 text-center">
          <Button
            variant="ghost"
            href="https://www.ei.go.kr"
            target="_blank"
            rel="noopener noreferrer"
            label="고용보험 공식 사이트에서 확인 →"
          />
        </div>
      </div>
    </div>
  );
}
