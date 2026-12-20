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
import { calcYearEnd, estimateYearInsurance } from "@/lib/calc-pay";
import { Card } from "@astryxdesign/core/Card";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Banner } from "@astryxdesign/core/Banner";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";

// 계산식은 lib/calc-pay.ts (2026년 귀속 = 2027년 1~2월 연말정산).
// 4대 보험료 칸이 비면 총급여로 어림하는데, 2026년에 낸 보험료라 2026년 요율(INSURANCE_PREV)을 쓴다 — page.tsx 가 넘긴다.
const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");
const num = (s: string) => Number((s || "0").replace(/,/g, ""));
const money = (raw: string) => {
  const v = raw.replace(/[^0-9]/g, "");
  return v ? Number(v).toLocaleString("ko-KR") : "";
};

const MONEY_FIELDS = [
  { key: "credit", label: "신용카드 사용액 (연)", hint: "" },
  { key: "debit", label: "체크카드·현금영수증 (연)", hint: "" },
  { key: "pensionSavings", label: "연금저축 납입액 (연)", hint: "600만 원까지 공제" },
  { key: "irp", label: "IRP 개인 납입액 (연)", hint: "연금저축과 합쳐 900만 원까지" },
  { key: "rent", label: "월세 낸 돈 (연)", hint: "무주택 세대주·총급여 8,000만 원 이하" },
  { key: "lifeInsurance", label: "보장성 보험료 (연)", hint: "100만 원까지" },
  { key: "medical", label: "의료비 (연)", hint: "총급여 3%를 넘는 부분" },
  { key: "education", label: "교육비 (연)", hint: "1명당 한도 안의 금액" },
] as const;
type MoneyKey = (typeof MONEY_FIELDS)[number]["key"];

export default function YearEndTaxCalculator({ prevRules, nextSteps }: { prevRules: InsuranceRules; nextSteps: CalcNextStep[] }) {
  const [pay, setPay] = useState("");
  const [prepaid, setPrepaid] = useState("");
  const [dependents, setDependents] = useState("1");
  const [kids, setKids] = useState("0");
  const [creditKids, setCreditKids] = useState("0");
  const [extra, setExtra] = useState<Record<MoneyKey, string>>({
    credit: "", debit: "", pensionSavings: "", irp: "", rent: "", lifeInsurance: "", medical: "", education: "",
  });

  // 주소 파라미터 — ?pay=4000&paid=150&family=3&kids=1&credit=1500&debit=500
  useCalcPrefill((p) => {
    const a = paramMoney(p, "pay");
    if (a !== null) setPay(a.toLocaleString("ko-KR"));
    const paid = paramMoney(p, "paid");
    if (paid !== null) setPrepaid(paid.toLocaleString("ko-KR"));
    const fam = paramInt(p, "family", 1, 11);
    if (fam !== null) setDependents(String(fam));
    const k = paramInt(p, "kids", 0, 10);
    if (k !== null) setKids(String(k));
    const ck = paramInt(p, "creditKids", 0, 10);
    if (ck !== null) setCreditKids(String(ck));
    const next: Partial<Record<MoneyKey, string>> = {};
    for (const f of MONEY_FIELDS) {
      const v = paramMoney(p, f.key);
      if (v !== null) next[f.key] = v.toLocaleString("ko-KR");
    }
    if (Object.keys(next).length) setExtra((prev) => ({ ...prev, ...next }));
  });

  const tracked = useRef(false);
  const result = useMemo(() => {
    const total = num(pay);
    if (!total) return null;
    const ins = estimateYearInsurance(total, prevRules);
    return calcYearEnd({
      totalPay: total,
      dependents: Math.max(1, num(dependents)),
      cardChildren: num(kids),
      children: num(creditKids),
      pensionPaid: ins.pension,
      insurancePaid: ins.insurance,
      creditCard: num(extra.credit),
      debitCard: num(extra.debit),
      pensionSavings: num(extra.pensionSavings),
      irp: num(extra.irp),
      rent: num(extra.rent),
      lifeInsurance: num(extra.lifeInsurance),
      medical: num(extra.medical),
      education: num(extra.education),
      prepaid: prepaid ? num(prepaid) : null,
    });
  }, [pay, prepaid, dependents, kids, creditKids, extra, prevRules]);

  useEffect(() => {
    if (result && !tracked.current) { tracked.current = true; track("calc_submit", { calc: "year-end-tax" }); }
  }, [result]);

  const refund = result?.refund ?? 0;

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
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--r-md)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"><CalcIcon name="year-end-tax" className="h-5 w-5" /></div>
              <VStack gap={0.5}>
                <Heading level={1}>2027 연말정산 환급 예상 계산기</Heading>
                <Text size="sm" color="secondary">2026년 귀속 (2027년 1~2월 연말정산) · 예상 금액</Text>
              </VStack>
            </HStack>
          </VStack>

          <Card elevation="low" padding={5}>
            <VStack gap={4}>
              <TextInput label="2026년 총급여 (원)" description="원천징수영수증·급여명세서의 과세 급여 합계 (식대 등 비과세 제외)" size="lg" inputMode="numeric"
                value={pay} onChange={(raw) => setPay(money(raw))} placeholder="예: 40,000,000" />
              <TextInput label="이미 낸 소득세 (원, 선택)" description="1년 동안 월급에서 뗀 소득세 합계 (지방소득세 제외). 비우면 어림해요" size="lg" inputMode="numeric"
                value={prepaid} onChange={(raw) => setPrepaid(money(raw))} placeholder="모르면 비워 두세요" />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <TextInput label="기본공제 인원 (본인 포함)" size="lg" inputMode="numeric" value={dependents}
                  onChange={(raw) => setDependents(raw.replace(/[^0-9]/g, "").slice(0, 2))} placeholder="1" />
                <TextInput label="기본공제 자녀 수" description="만 20세 이하" size="lg" inputMode="numeric" value={kids}
                  onChange={(raw) => setKids(raw.replace(/[^0-9]/g, "").slice(0, 2))} placeholder="0" />
                <TextInput label="그중 만 9세 이상" description="자녀세액공제 대상" size="lg" inputMode="numeric" value={creditKids}
                  onChange={(raw) => setCreditKids(raw.replace(/[^0-9]/g, "").slice(0, 2))} placeholder="0" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {MONEY_FIELDS.map((f) => (
                  <TextInput key={f.key} label={f.label} description={f.hint || undefined} size="lg" inputMode="numeric"
                    value={extra[f.key]} onChange={(raw) => setExtra((prev) => ({ ...prev, [f.key]: money(raw) }))} placeholder="0" />
                ))}
              </div>
            </VStack>
          </Card>

          {result && (
            <VStack gap={3}>
              <Card variant="blue" padding={5}>
                <VStack gap={1}>
                  <Text size="sm" color="secondary">{refund >= 0 ? "예상 환급액 (지방소득세 포함)" : "예상 추가 납부액 (지방소득세 포함)"}</Text>
                  <Text size="3xl" weight="bold">{fmt(Math.abs(refund))}원</Text>
                  <Text size="sm" color="secondary">
                    결정세액 {fmt(result.determined)}원 · 이미 낸 세금 {fmt(result.prepaid)}원{result.prepaidEstimated ? " (어림)" : ""}
                  </Text>
                </VStack>
              </Card>

              <Card elevation="low" padding={5}>
                <VStack gap={2}>
                  <Heading level={2}>계산 내역</Heading>
                  {[
                    { label: "총급여", value: result.totalPay },
                    { label: "근로소득공제", value: -result.earnedDeduction },
                    { label: "기본공제", value: -result.personal },
                    { label: "신용카드 등 소득공제", value: -result.card },
                    { label: "과세표준", value: result.taxBase, strong: true },
                    { label: "산출세액", value: result.calculated, strong: true },
                    { label: "근로소득세액공제", value: -result.earnedCredit },
                    { label: "자녀세액공제", value: -result.childCredit },
                    { label: "연금계좌세액공제", value: -result.pensionCredit },
                    { label: result.usedStandard ? "표준세액공제" : "보험·의료·교육·월세 세액공제", value: -result.specialCredit },
                    { label: "결정세액 (소득세)", value: result.determined, strong: true },
                  ].map((row) => (
                    <HStack key={row.label} justify="between" gap={3} className={row.strong ? "border-t border-[var(--border)] pt-2" : ""}>
                      <Text size="sm" color={row.strong ? "primary" : "secondary"} weight={row.strong ? "semibold" : "normal"}>{row.label}</Text>
                      <Text size="sm" weight="semibold">{row.value < 0 ? `−${fmt(-row.value)}` : fmt(row.value)}원</Text>
                    </HStack>
                  ))}
                </VStack>
              </Card>

              <Banner
                status="info"
                title="어림 계산이에요"
                description={
                  <VStack gap={1}>
                    {result.prepaidEstimated && (
                      <Text as="p" size="sm" color="inherit">• 이미 낸 세금을 비워 두셔서, 카드·연금저축 같은 공제 없이 1년을 보냈을 때의 세금으로 어림했어요. 급여명세서의 소득세 합계를 넣으면 더 정확해요.</Text>
                    )}
                    <Text as="p" size="sm" color="inherit">• 국민연금·건강·고용보험료는 총급여와 2026년 요율로 어림해 공제했어요.</Text>
                    <Text as="p" size="sm" color="inherit">• 전통시장·대중교통 추가 공제, 주택자금·청약저축 공제, 기부금, 출산·입양 세액공제는 넣지 않았어요.</Text>
                    <Text as="p" size="sm" color="inherit">• 실제 환급액은 회사 연말정산 결과(홈택스 간소화 자료)로 정해져요.</Text>
                  </VStack>
                }
              />
            </VStack>
          )}

          <CalcNextSteps items={nextSteps} calc="year-end-tax" ready={!!result} />
        </VStack>
      </div>
    </div>
  );
}
