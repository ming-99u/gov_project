"use client";

import { Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow } from "@astryxdesign/core/Table";
import { useState, useMemo } from "react";
import { Card } from "@astryxdesign/core/Card";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Button } from "@astryxdesign/core/Button";
import { Banner } from "@astryxdesign/core/Banner";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Divider } from "@astryxdesign/core/Divider";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import CalcIcon from "@/components/CalcIcon";
import { track } from "@/lib/track";
import { paramBool, paramEnum, paramMoney } from "@/lib/calc-params";
import { useCalcPrefill } from "@/lib/use-calc-prefill";
import { EARNED_INCOME_PREV, calcEarnedIncome, type EarnedIncomeHousehold, type EarnedIncomeRules } from "@/lib/calc-rules";
import type { CalcNextStep } from "@/lib/detail-blocks";
import CalcNextSteps from "@/components/CalcNextSteps";

// 법정 수치·계산식은 lib/calc-rules.ts 한 곳에서 관리한다 — 화면에 쓰는 값은 서버가 DB(calc_rule)에서 읽어 prop 으로 준다.
/** 금액 표기 — 1억 이상은 억+만 단위로 */
const unit = (v: number) => {
  if (v >= 100_000_000) {
    const e = Math.floor(v / 100_000_000);
    const m = Math.round((v % 100_000_000) / 10_000);
    return m ? `${e}억 ${m.toLocaleString("ko-KR")}만 원` : `${e}억 원`;
  }
  return `${Math.round(v / 10_000).toLocaleString("ko-KR")}만 원`;
};
const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");

const TYPES: { v: EarnedIncomeHousehold; label: string; hint: string }[] = [
  { v: "single", label: "단독", hint: "배우자·부양자녀·70세 이상 부모 없음" },
  { v: "singleEarner", label: "홑벌이", hint: "배우자 소득 300만 원 미만 또는 부양가족 있음" },
  { v: "dual", label: "맞벌이", hint: "부부가 각각 300만 원 이상 벌어요" },
];

const comma = (raw: string) => {
  const v = raw.replace(/[^0-9]/g, "");
  return v ? Number(v).toLocaleString("ko-KR") : "";
};
const toNum = (s: string) => Number((s || "0").replace(/,/g, ""));

export default function EarnedIncomeCalculator({ rules, nextSteps }: { rules: EarnedIncomeRules; nextSteps: CalcNextStep[] }) {
  const [household, setHousehold] = useState<EarnedIncomeHousehold>("single");
  const [pay, setPay] = useState("");
  const [assets, setAssets] = useState("");
  const [late, setLate] = useState(false);
  const [calculated, setCalculated] = useState(false);

  // 주소 파라미터 — ?household=dual&pay=3000&assets=5000&late=1 (lib/calc-params.ts). 금액은 원·만 원 모두 읽는다
  const HOUSEHOLDS = ["single", "singleEarner", "dual"] as const;
  useCalcPrefill((p) => {
    const householdParam = paramEnum(p, "household", HOUSEHOLDS);
    const payParam = paramMoney(p, "pay");
    const assetsParam = paramMoney(p, "assets");
    const lateParam = paramBool(p, "late");
    if (householdParam !== null) setHousehold(householdParam);
    if (payParam !== null) setPay(payParam.toLocaleString("ko-KR"));
    if (assetsParam !== null) setAssets(assetsParam.toLocaleString("ko-KR"));
    if (lateParam !== null) setLate(lateParam);
    if (payParam !== null) setCalculated(true);
  });

  const result = useMemo(
    () => calcEarnedIncome({ household, grossPay: toNum(pay), assets: toNum(assets), late }, rules),
    [household, pay, assets, late, rules]
  );

  const canCalc = toNum(pay) > 0;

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
              <CalcIcon name="earned-income" className="h-5 w-5" />
            </div>
            <VStack gap={0.5}>
              <Heading level={1}>근로장려금 계산기</Heading>
              <Text as="p" size="sm" color="secondary">
                {EARNED_INCOME_PREV.year + 1}년 귀속(2026년 신청) · 최대 {unit(rules.maxAmount.single)}~{unit(rules.maxAmount.dual)}
              </Text>
            </VStack>
          </HStack>
        </VStack>

        {/* 조건 안내 */}
        <Banner status="info" title="받을 수 있는 조건" collapsible={false} className="mb-4">
          <VStack gap={1}>
            <Text as="p" size="sm">① 부부합산 총소득이 단독 {unit(rules.incomeCap.single)}, 홑벌이 {unit(rules.incomeCap.singleEarner)}, 맞벌이 {unit(rules.incomeCap.dual)} 미만</Text>
            <Text as="p" size="sm">② 가구원 전체 재산 합계 {unit(rules.assetCap)} 미만 (부채는 빼지 않아요)</Text>
            <Text as="p" size="sm">③ 2025년에 근로·사업·종교인 소득이 있어요 (사업자는 업종별 조정률을 곱해요)</Text>
          </VStack>
        </Banner>

        {/* 입력 카드 */}
        <Card elevation="low" padding={5}>
          <VStack gap={5}>

            {/* 가구유형 */}
            <VStack gap={2}>
              <Text as="p" size="sm" weight="semibold">가구유형</Text>
              <SegmentedControl
                label="가구유형"
                layout="fill"
                value={household}
                onChange={(v) => { setHousehold(v as EarnedIncomeHousehold); setCalculated(false); }}
              >
                {TYPES.map((t) => (
                  <SegmentedControlItem key={t.v} value={t.v} label={t.label} />
                ))}
              </SegmentedControl>
              <Text as="p" size="sm" color="secondary">
                {TYPES.find((t) => t.v === household)?.hint}
              </Text>
            </VStack>

            {/* 총급여액 */}
            <TextInput
              label="부부합산 총급여액 등 (연) (원)"
              description="근로소득 + 사업소득(총수입 × 업종별 조정률) + 종교인소득"
              inputMode="numeric"
              value={pay}
              onChange={(v) => { setPay(comma(v)); setCalculated(false); }}
              placeholder="예: 15,000,000"
            />

            {/* 재산 */}
            <TextInput
              label="가구원 재산 합계 (원)"
              description={`주택·전세금·예금·자동차 등. ${unit(rules.assetCutStart)} 이상이면 50%만 지급돼요`}
              inputMode="numeric"
              value={assets}
              onChange={(v) => { setAssets(comma(v)); setCalculated(false); }}
              placeholder="예: 80,000,000"
            />

            {/* 신청 시기 */}
            <VStack gap={2}>
              <Text as="p" size="sm" weight="semibold">신청 시기</Text>
              <SegmentedControl
                label="신청 시기"
                layout="fill"
                value={String(late)}
                onChange={(v) => { setLate(v === "true"); setCalculated(false); }}
              >
                <SegmentedControlItem value="false" label="정기 신청" />
                <SegmentedControlItem value="true" label="기한 후 신청" />
              </SegmentedControl>
              <Text size="sm" color="secondary">정기 신청은 5.1~6.1, 기한 후 신청은 12.1까지이고 95%만 지급돼요.</Text>
            </VStack>

            <Button
              variant="primary"
              size="lg"
              width="100%"
              label="근로장려금 계산하기"
              isDisabled={!canCalc}
              onClick={() => { if (!canCalc) return; setCalculated(true); track("calc_submit", { calc: "earned-income" }); }}
            />
          </VStack>
        </Card>

        {/* 결과 */}
        {calculated && (
          <VStack gap={3} className="mt-4">
            {result.eligible ? (
              <>
                <Card variant="blue" padding={5}>
                  <VStack gap={1}>
                    <Text as="p" size="sm" color="secondary">예상 근로장려금</Text>
                    <Text as="p" size="3xl" weight="bold" color="accent">{fmt(result.amount)}원</Text>
                    <Text as="p" size="sm">
                      최대 {unit(result.max)} 중 {Math.round(result.ratio * 100)}% · {result.step === "rise" ? "점증 구간" : result.step === "flat" ? "평탄 구간" : "점감 구간"}
                    </Text>
                  </VStack>
                </Card>

                <Card elevation="low" padding={5}>
                  <VStack gap={2}>
                    <Heading level={2}>계산 내역</Heading>
                    {[
                      { label: "산정액 (총급여액 등 기준)", value: `${fmt(result.raw)}원` },
                      { label: `재산 감액 (${unit(rules.assetCutStart)} 이상 50%)`, value: result.assetCut < 1 ? "−50%" : "해당 없음" },
                      { label: "기한 후 신청 감액 (5%)", value: result.lateCut < 1 ? "−5%" : "해당 없음" },
                      { label: "최종 예상액", value: `${fmt(result.amount)}원`, highlight: true },
                    ].map((row) => (
                      <VStack key={row.label} gap={2}>
                        {row.highlight && <Divider />}
                        <HStack gap={3} align="center" justify="between">
                          <Text size="sm" weight={row.highlight ? "bold" : undefined} color={row.highlight ? "primary" : "secondary"}>{row.label}</Text>
                          <Text size="sm" weight="semibold" color={row.highlight ? "accent" : "primary"} className="shrink-0">{row.value}</Text>
                        </HStack>
                      </VStack>
                    ))}
                  </VStack>
                </Card>

                <Card elevation="low" padding={5}>
                  <Heading level={2} className="mb-3">가구유형별 구간</Heading>
                  <Table className="w-full text-xs">
                    <TableHeader>
                      <TableRow className="text-[var(--text-muted)]">
                        <TableHeaderCell className="py-1.5 text-left font-semibold">총급여액 등</TableHeaderCell>
                        <TableHeaderCell className="py-1.5 text-center font-semibold">단독</TableHeaderCell>
                        <TableHeaderCell className="py-1.5 text-center font-semibold">홑벌이</TableHeaderCell>
                        <TableHeaderCell className="py-1.5 text-center font-semibold">맞벌이</TableHeaderCell>
                      </TableRow>
                    </TableHeader>
                    <TableBody className="divide-y divide-[var(--border)]">
                      {[
                        ["점증 구간", `${unit(rules.riseEnd.single)} 미만`, `${unit(rules.riseEnd.singleEarner)} 미만`, `${unit(rules.riseEnd.dual)} 미만`],
                        ["평탄 (최대)", `${unit(rules.flatEnd.single)} 미만`, `${unit(rules.flatEnd.singleEarner)} 미만`, `${unit(rules.flatEnd.dual)} 미만`],
                        ["점감 구간", `${unit(rules.incomeCap.single)} 미만`, `${unit(rules.incomeCap.singleEarner)} 미만`, `${unit(rules.incomeCap.dual)} 미만`],
                        ["최대 지급액", unit(rules.maxAmount.single), unit(rules.maxAmount.singleEarner), unit(rules.maxAmount.dual)],
                      ].map(([label, ...cells]) => (
                        <TableRow key={label}>
                          <TableCell className="py-1.5 text-[var(--text-muted)]">{label}</TableCell>
                          {cells.map((c, i) => (
                            <TableCell key={i} className="py-1.5 text-center font-medium text-[var(--text-muted)]">{c}</TableCell>
                          ))}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  <Text as="p" size="sm" color="secondary" className="mt-2">단독 400만 원·홑벌이 700만 원·맞벌이 800만 원까지는 번 만큼 비례해서 늘어나요.</Text>
                </Card>

                <Banner status="info" title="신청 전에 확인하세요" collapsible={false}>
                  <VStack gap={1}>
                    <Text as="p" size="sm">• 정기 신청은 5월 1일~6월 1일, 기한 후 신청은 12월 1일까지예요. 기한 후에는 95%만 받아요.</Text>
                    <Text as="p" size="sm">• 자녀장려금은 따로 신청해요 (18세 미만 자녀, 부부합산 7,000만 원 미만).</Text>
                    <Text as="p" size="sm">• 실제 결정액은 국세청의 소득·재산 심사로 정해져요.</Text>
                  </VStack>
                </Banner>
              </>
            ) : (
              <Card elevation="low" padding={5}>
                <VStack gap={3}>
                  <Text as="p" weight="bold">이 조건으로는 근로장려금을 받기 어려워요</Text>
                  <Text as="p" size="sm" color="secondary">
                    {result.reason === "income"
                      ? `부부합산 총소득이 ${unit(result.cap)} 기준을 넘었어요. 총소득은 근로소득에 이자·배당·연금소득까지 더한 금액이에요.`
                      : result.reason === "asset"
                        ? `가구원 재산 합계가 ${unit(rules.assetCap)} 이상이에요. 부채는 차감하지 않아요.`
                        : "산정액이 최소 지급 기준(1만 5천 원)보다 적어요. 소득이 아주 낮으면 금액이 0원이 될 수 있어요."}
                  </Text>
                  <HStack gap={2} wrap="wrap">
                    <Button href="/calculator/welfare" label="복지 자격 진단 →" />
                    <Button href="/guide/after-quitting" label="퇴사·구직 지원 보기 →" />
                  </HStack>
                </VStack>
              </Card>
            )}

            {/* 계산 결과 바로 아래 — 지금 접수 중인 지원사업·준비서류로 이어 준다 (lib/calc-next-steps.ts) */}
          </VStack>
        )}

        {/* 계산 전(첫 화면)에도 지원사업 링크를 그려 둔다 — JS 없는 크롤러가 읽을 수 있게 */}
        <CalcNextSteps items={nextSteps} calc="earned-income" ready={calculated} />

        <div className="mt-6 text-center">
          <Button
            variant="ghost"
            href="https://www.hometax.go.kr"
            target="_blank"
            rel="noopener noreferrer"
            label="홈택스에서 근로장려금 신청·모의계산 →"
          />
        </div>
      </div>
    </div>
  );
}
