"use client";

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
import type { CalcNextStep } from "@/lib/detail-blocks";
import CalcNextSteps from "@/components/CalcNextSteps";
import { track } from "@/lib/track";
import { paramEnum, paramMoney } from "@/lib/calc-params";
import { useCalcPrefill } from "@/lib/use-calc-prefill";
import { calcBasicPension, type BasicPensionRules, type PensionArea, type PensionHousehold } from "@/lib/calc-rules";

// 법정 수치·계산식은 lib/calc-rules.ts 한 곳에서 관리한다
const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");
/** 금액 표기 — 1억 이상은 억+만 단위, 그 아래는 만 원 단위(소수 한 자리까지) */
const man = (n: number) => {
  if (n >= 100_000_000) {
    const e = Math.floor(n / 100_000_000);
    const m = Math.round((n % 100_000_000) / 10_000);
    return m ? `${e}억 ${m.toLocaleString("ko-KR")}만 원` : `${e}억 원`;
  }
  const v = n / 10_000;
  return `${v.toLocaleString("ko-KR", { maximumFractionDigits: 1 })}만 원`;
};

const AREAS: { v: PensionArea; label: string; hint: string }[] = [
  { v: "metro", label: "대도시", hint: "특별시·광역시의 구, 특례시" },
  { v: "city", label: "중소도시", hint: "도의 시, 세종" },
  { v: "rural", label: "농어촌", hint: "도의 군" },
];

const comma = (raw: string) => {
  const v = raw.replace(/[^0-9]/g, "");
  return v ? Number(v).toLocaleString("ko-KR") : "";
};
const toNum = (s: string) => Number((s || "0").replace(/,/g, ""));

export default function BasicPensionCalculator({ rules, nextSteps }: { rules: BasicPensionRules; nextSteps: CalcNextStep[] }) {
  const [household, setHousehold] = useState<PensionHousehold>("single");
  const [work, setWork] = useState("");
  const [national, setNational] = useState("");
  const [other, setOther] = useState("");
  const [general, setGeneral] = useState("");
  const [financial, setFinancial] = useState("");
  const [debt, setDebt] = useState("");
  const [area, setArea] = useState<PensionArea>("metro");
  const [calculated, setCalculated] = useState(false);

  // 주소 파라미터 — ?household=couple&work=100&national=40&general=20000&area=city (lib/calc-params.ts)
  const HOUSEHOLDS = ["single", "couple"] as const;
  const AREA_KEYS = ["metro", "city", "rural"] as const;
  useCalcPrefill((p) => {
    const householdParam = paramEnum(p, "household", HOUSEHOLDS);
    const areaParam = paramEnum(p, "area", AREA_KEYS);
    const nums = {
      work: paramMoney(p, "work"),
      national: paramMoney(p, "national"),
      other: paramMoney(p, "other"),
      general: paramMoney(p, "general"),
      financial: paramMoney(p, "financial"),
      debt: paramMoney(p, "debt"),
    };
    if (householdParam !== null) setHousehold(householdParam);
    if (areaParam !== null) setArea(areaParam);
    if (nums.work !== null) setWork(nums.work.toLocaleString("ko-KR"));
    if (nums.national !== null) setNational(nums.national.toLocaleString("ko-KR"));
    if (nums.other !== null) setOther(nums.other.toLocaleString("ko-KR"));
    if (nums.general !== null) setGeneral(nums.general.toLocaleString("ko-KR"));
    if (nums.financial !== null) setFinancial(nums.financial.toLocaleString("ko-KR"));
    if (nums.debt !== null) setDebt(nums.debt.toLocaleString("ko-KR"));
    const hasFigure = Object.values(nums).some((v) => v !== null);
    if (hasFigure) setCalculated(true);
  });

  const result = useMemo(
    () =>
      calcBasicPension({
        household,
        workIncome: toNum(work),
        otherIncome: toNum(national) + toNum(other),
        generalAssets: toNum(general),
        financialAssets: toNum(financial),
        debt: toNum(debt),
        area,
        nationalPension: toNum(national),
      }, rules),
    [household, work, national, other, general, financial, debt, area, rules]
  );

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
              <CalcIcon name="basic-pension" className="h-5 w-5" />
            </div>
            <VStack gap={0.5}>
              <Heading level={1}>{rules.year} 기초연금 모의계산기</Heading>
              <Text as="p" size="sm" color="secondary">
                {rules.amountYear}년 고시 금액{rules.amountYear < rules.year ? ` (${rules.year}년 금액은 1월 고시 전)` : ""} · 단독 최대 {fmt(rules.baseAmount)}원 · 부부 {fmt(rules.baseAmount * rules.coupleRate * 2)}원
              </Text>
            </VStack>
          </HStack>
        </VStack>

        {/* 조건 안내 */}
        <Banner status="info" title="받을 수 있는 조건" collapsible={false} className="mb-4">
          <VStack gap={1}>
            <Text as="p" size="sm">① 만 65세 이상 (생일이 속한 달의 1개월 전부터 신청 가능)</Text>
            <Text as="p" size="sm">② 소득인정액이 선정기준액 이하 — 단독 {man(rules.selectSingle)}, 부부 {man(rules.selectCouple)}</Text>
            <Text as="p" size="sm">③ 공무원·군인·사립학교교직원 연금 수급자와 그 배우자는 제외돼요</Text>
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
                onChange={(v) => { setHousehold(v as PensionHousehold); setCalculated(false); }}
              >
                <SegmentedControlItem value="single" label="단독가구" />
                <SegmentedControlItem value="couple" label="부부가구" />
              </SegmentedControl>
              <Text size="sm" color="secondary">부부가구는 부부가 둘 다 수급할 때 골라요.</Text>
            </VStack>

            {/* 소득 */}
            <div className="grid gap-4 sm:grid-cols-3">
              {[
                { label: "월 근로소득", value: work, set: setWork, ph: "0", hint: "일해서 버는 돈" },
                { label: "국민연금 월 수령액", value: national, set: setNational, ph: "0", hint: "받고 있다면" },
                { label: "그 밖의 월 소득", value: other, set: setOther, ph: "0", hint: "사업·이자·임대" },
              ].map((f) => (
                <TextInput
                  key={f.label}
                  label={`${f.label} (원)`}
                  description={f.hint}
                  inputMode="numeric"
                  value={f.value}
                  onChange={(v) => { f.set(comma(v)); setCalculated(false); }}
                  placeholder={f.ph}
                />
              ))}
            </div>

            {/* 재산 */}
            <div className="grid gap-4 sm:grid-cols-3">
              {[
                { label: "일반재산", value: general, set: setGeneral, ph: "예: 300,000,000", hint: "주택·전세보증금·토지" },
                { label: "금융재산", value: financial, set: setFinancial, ph: "예: 30,000,000", hint: "예금·주식·보험" },
                { label: "부채", value: debt, set: setDebt, ph: "0", hint: "대출 잔액" },
              ].map((f) => (
                <TextInput
                  key={f.label}
                  label={`${f.label} (원)`}
                  description={f.hint}
                  inputMode="numeric"
                  value={f.value}
                  onChange={(v) => { f.set(comma(v)); setCalculated(false); }}
                  placeholder={f.ph}
                />
              ))}
            </div>
            <Text as="p" size="sm" color="secondary">
              재산은 시세가 아니라 공시가격(시가표준액) 기준이에요. 금융재산은 2,000만 원까지 빼고 계산해요.
            </Text>

            {/* 지역 */}
            <VStack gap={2}>
              <Text as="p" size="sm" weight="semibold">거주 지역</Text>
              <SegmentedControl
                label="거주 지역"
                layout="fill"
                value={area}
                onChange={(v) => { setArea(v as PensionArea); setCalculated(false); }}
              >
                {AREAS.map((a) => (
                  <SegmentedControlItem key={a.v} value={a.v} label={a.label} />
                ))}
              </SegmentedControl>
              <Text as="p" size="sm" color="secondary">
                {AREAS.find((a) => a.v === area)?.hint} · 기본재산액 {man(rules.baseProperty[area])}을 빼요
              </Text>
            </VStack>

            <Button
              variant="primary"
              size="lg"
              width="100%"
              label="기초연금 계산하기"
              onClick={() => { setCalculated(true); track("calc_submit", { calc: "basic-pension" }); }}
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
                    <Text as="p" size="sm" color="secondary">
                      {household === "couple" ? "두 분 합계 예상 월 수령액" : "예상 월 수령액"}
                    </Text>
                    <Text as="p" size="3xl" weight="bold" color="accent">{fmt(result.monthlyTotal)}원</Text>
                    <Text as="p" size="sm">
                      {household === "couple"
                        ? `1인 ${fmt(result.monthlyEach)}원 × 2명 · 부부 20% 감액 반영`
                        : `연 ${fmt(result.yearly)}원 · 선정기준액의 ${result.ratio.toFixed(1)}%`}
                    </Text>
                  </VStack>
                </Card>

                <Card elevation="low" padding={5}>
                  <VStack gap={2}>
                    <Heading level={2}>소득인정액 계산</Heading>
                    {[
                      { label: "소득평가액 (근로소득의 70% + 기타소득)", value: `${fmt(result.workAssessed + toNum(national) + toNum(other))}원` },
                      { label: "재산의 월 소득환산액", value: `${fmt(result.propertyConverted)}원` },
                      { label: "소득인정액", value: `${fmt(result.assessed)}원`, highlight: true },
                      { label: "선정기준액", value: `${fmt(result.select)}원` },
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
                  <VStack gap={2}>
                    <Heading level={2}>지급액 계산</Heading>
                    {[
                      { label: household === "couple" ? "1인 기준금액 (부부 20% 감액)" : "기준연금액", value: `${fmt(result.base)}원` },
                      { label: "소득역전방지 조정", value: result.antiInversion ? "적용됨" : "해당 없음" },
                      { label: "최종 월 수령액", value: `${fmt(result.monthlyEach)}원`, highlight: true },
                    ].map((row) => (
                      <VStack key={row.label} gap={2}>
                        {row.highlight && <Divider />}
                        <HStack gap={3} align="center" justify="between">
                          <Text size="sm" weight={row.highlight ? "bold" : undefined} color={row.highlight ? "primary" : "secondary"}>{row.label}</Text>
                          <Text size="sm" weight="semibold" color={row.highlight ? "accent" : "primary"} className="shrink-0">{row.value}</Text>
                        </HStack>
                      </VStack>
                    ))}
                    {result.antiInversion && (
                      <Card variant="muted" padding={3}>
                        <Text as="p" size="sm" color="secondary">
                          소득인정액과 기초연금을 합쳐도 선정기준액을 넘지 않도록 조정돼요. 재산이 많을수록 받는 금액이 줄어드는 이유예요.
                        </Text>
                      </Card>
                    )}
                  </VStack>
                </Card>

                {result.pensionLinkRisk && (
                  <Banner status="warning" title="국민연금 연계감액 가능성" collapsible={false}>
                    <Text as="p" size="sm">
                      국민연금 월 수령액이 기준연금액의 150%({fmt(result.pensionLinkThreshold)}원)를 넘어요. 가입기간으로 정해지는
                      소득재분배급여금액(A급여)에 따라 기초연금이 더 줄어들 수 있어요. 국민연금공단(1355)에서 A급여를 확인해 보세요.
                    </Text>
                  </Banner>
                )}

                <Banner status="info" title="참고사항" collapsible={false}>
                  <VStack gap={1}>
                    <Text as="p" size="sm">• 만 65세 생일이 속한 달의 1개월 전부터 주민센터·복지로·정부24에서 신청할 수 있어요.</Text>
                    <Text as="p" size="sm">• 소득·재산 조사 결과에 따라 실제 금액은 달라질 수 있어요. 이 계산은 참고용이에요.</Text>
                    <Text as="p" size="sm">• 부부가 둘 다 받으면 각자 20%씩 감액돼요 ({rules.amountYear}년 고시 기준 1인 {fmt(result.base)}원).</Text>
                  </VStack>
                </Banner>
              </>
            ) : (
              <Card elevation="low" padding={5}>
                <VStack gap={3}>
                  <Text as="p" weight="bold">소득인정액이 선정기준액을 넘어요</Text>
                  <Text as="p" size="sm" color="secondary">
                    소득인정액 {fmt(result.assessed)}원이 {household === "couple" ? "부부" : "단독"} 선정기준액 {fmt(result.select)}원을{" "}
                    {fmt(result.assessed - result.select)}원 넘었어요. 재산을 줄이거나 소득이 낮아지면 다음 조사 때 대상이 될 수 있어요.
                  </Text>
                  <HStack gap={2} wrap="wrap">
                    <Button href="/calculator/welfare" label="복지 자격 진단 →" />
                    <Button href="/category/welfare" label="생활·복지 지원 보기 →" />
                  </HStack>
                </VStack>
              </Card>
            )}
          </VStack>
        )}

        {/* 계산 전(첫 화면)에도 지원사업 링크를 그려 둔다 — JS 없는 크롤러가 읽을 수 있게 */}
        <CalcNextSteps items={nextSteps} calc="basic-pension" ready={calculated} />

        <div className="mt-6 text-center">
          <Button
            variant="ghost"
            href="https://www.bokjiro.go.kr"
            target="_blank"
            rel="noopener noreferrer"
            label="복지로에서 기초연금 모의계산·신청 →"
          />
        </div>
      </div>
    </div>
  );
}
