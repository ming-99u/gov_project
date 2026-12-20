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
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { Badge } from "@astryxdesign/core/Badge";
import CalcIcon from "@/components/CalcIcon";
import type { CalcNextStep } from "@/lib/detail-blocks";
import CalcNextSteps from "@/components/CalcNextSteps";
import { track } from "@/lib/track";
import { paramBool, paramEnum, paramMoney } from "@/lib/calc-params";
import { useCalcPrefill } from "@/lib/use-calc-prefill";
import { calcJeonse, type JeonseRegion, type JeonseRules } from "@/lib/calc-rules";

// 법정 수치·계산식은 lib/calc-rules.ts 한 곳에서 관리한다 — 화면에 쓰는 값은 서버가 DB(calc_rule)에서 읽어 prop 으로 준다.
const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");
const eok = (n: number) => (n >= 100_000_000 ? `${Math.round(n / 1_000_000) / 100}억 원` : `${fmt(n)}원`);

const comma = (raw: string) => {
  const v = raw.replace(/[^0-9]/g, "");
  return v ? Number(v).toLocaleString("ko-KR") : "";
};
const toNum = (s: string) => Number((s || "0").replace(/,/g, ""));

export default function JeonseLoanCalculator({ rules, nextSteps }: { rules: JeonseRules; nextSteps: CalcNextStep[] }) {
  const [deposit, setDeposit] = useState("");
  const [income, setIncome] = useState("");
  const [region, setRegion] = useState<JeonseRegion>("capital");
  const [newlywed, setNewlywed] = useState(false);
  const [youth, setYouth] = useState(false);
  const [twoKids, setTwoKids] = useState(false);
  const [newborn, setNewborn] = useState(false);
  const [dual, setDual] = useState(false);
  const [calculated, setCalculated] = useState(false);

  // 주소 파라미터 — ?deposit=20000&income=4000&region=capital&newlywed=1 (lib/calc-params.ts). 금액은 원·만 원 모두 읽는다
  const REGIONS = ["capital", "local"] as const;
  useCalcPrefill((p) => {
    const dep = paramMoney(p, "deposit");
    const inc = paramMoney(p, "income");
    const regionParam = paramEnum(p, "region", REGIONS);
    const flags = {
      newlywed: paramBool(p, "newlywed"),
      youth: paramBool(p, "youth"),
      twoKids: paramBool(p, "twoKids"),
      newborn: paramBool(p, "newborn"),
      dual: paramBool(p, "dual"),
    };
    if (dep !== null) setDeposit(dep.toLocaleString("ko-KR"));
    if (inc !== null) setIncome(inc.toLocaleString("ko-KR"));
    if (regionParam !== null) setRegion(regionParam);
    if (flags.newlywed !== null) setNewlywed(flags.newlywed);
    if (flags.youth !== null) setYouth(flags.youth);
    if (flags.twoKids !== null) setTwoKids(flags.twoKids);
    if (flags.newborn !== null) setNewborn(flags.newborn);
    if (flags.dual !== null) setDual(flags.dual);
    if (dep !== null && inc !== null) setCalculated(true);
  });

  const result = useMemo(
    () => calcJeonse({ deposit: toNum(deposit), income: toNum(income), region, newlywed, youth, twoKids, newborn, dualIncome: dual }, rules),
    [deposit, income, region, newlywed, youth, twoKids, newborn, dual, rules]
  );

  const canCalc = toNum(deposit) > 0 && toNum(income) > 0;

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
              <CalcIcon name="jeonse-loan" className="h-5 w-5" />
            </div>
            <VStack gap={0.5}>
              <Heading level={1}>{rules.year} 전세대출 한도·이자 비교 계산기</Heading>
              <Text as="p" size="sm" color="secondary">
                2026년 10월 고시 주택도시기금 금리 기준 · 버팀목·청년·신혼·신생아 특례
              </Text>
            </VStack>
          </HStack>
        </VStack>

        {/* 조건 안내 */}
        <Banner status="info" title="공통 조건" collapsible={false} className="mb-4">
          <VStack gap={1}>
            <Text as="p" size="sm">① 세대주와 세대원 전원이 무주택이어야 해요</Text>
            <Text as="p" size="sm">② 부부합산 순자산 {eok(rules.netAssetCap)} 이하</Text>
            <Text as="p" size="sm">③ 임대차계약을 맺고 보증금의 5% 이상을 냈어야 해요</Text>
          </VStack>
        </Banner>

        {/* 입력 카드 */}
        <Card elevation="low" padding={5}>
          <VStack gap={5}>

            <div className="grid gap-4 sm:grid-cols-2">
              <TextInput
                label="임차보증금 (전세금) (원)"
                inputMode="numeric"
                value={deposit}
                onChange={(v) => { setDeposit(comma(v)); setCalculated(false); }}
                placeholder="예: 300,000,000"
              />
              <TextInput
                label="부부합산 연소득 (원)"
                inputMode="numeric"
                value={income}
                onChange={(v) => { setIncome(comma(v)); setCalculated(false); }}
                placeholder="예: 40,000,000"
              />
            </div>

            {/* 지역 */}
            <VStack gap={2}>
              <Text as="p" size="sm" weight="semibold">집 소재지</Text>
              <SegmentedControl
                label="집 소재지"
                layout="fill"
                value={region}
                onChange={(v) => { setRegion(v as JeonseRegion); setCalculated(false); }}
              >
                <SegmentedControlItem value="capital" label="수도권" />
                <SegmentedControlItem value="local" label="지방" />
              </SegmentedControl>
              <Text size="sm" color="secondary">수도권은 서울·경기·인천이고, 지방은 금리가 0.2%p 낮아요.</Text>
            </VStack>

            {/* 해당 조건 */}
            <VStack gap={2}>
              <Text as="p" size="sm" weight="semibold">해당하는 조건 (여러 개 선택)</Text>
              <HStack gap={2} wrap="wrap">
                {[
                  { on: newlywed, set: setNewlywed, label: "혼인 7년 이내" },
                  { on: youth, set: setYouth, label: "만 19~34세" },
                  { on: twoKids, set: setTwoKids, label: "2자녀 이상" },
                  { on: newborn, set: setNewborn, label: "출산·입양 2년 이내" },
                  { on: dual, set: setDual, label: "맞벌이" },
                ].map((o) => (
                  <ToggleButton
                    key={o.label}
                    label={o.label}
                    isPressed={o.on}
                    onPressedChange={() => { o.set(!o.on); setCalculated(false); }}
                  />
                ))}
              </HStack>
              <Text as="p" size="sm" color="secondary">
                조건을 고르면 그 상품까지 함께 비교해요. 해당하지 않는 상품은 &lsquo;대상 아님&rsquo;으로 표시돼요.
              </Text>
            </VStack>

            <Button
              variant="primary"
              size="lg"
              width="100%"
              label="한도·이자 비교하기"
              isDisabled={!canCalc}
              onClick={() => { if (!canCalc) return; setCalculated(true); track("calc_submit", { calc: "jeonse-loan" }); }}
            />
          </VStack>
        </Card>

        {/* 결과 */}
        {calculated && (
          <VStack gap={3} className="mt-4">
            {result.best ? (
              <Card variant="blue" padding={5}>
                <VStack gap={1}>
                  <Text as="p" size="sm" color="secondary">내 조건에서 가장 유리한 상품</Text>
                  <Text as="p" size="2xl" weight="bold" color="accent">{result.best.name}</Text>
                  <Text as="p">
                    한도 {eok(result.best.limit)} · 연 {result.best.rate}% · 월 이자 {fmt(result.best.monthlyInterest)}원
                  </Text>
                  <Text as="p" size="sm">
                    {result.saving > 0
                      ? `가장 비싼 상품보다 월 ${fmt(result.saving)}원 적어요 (연 ${fmt(result.saving * 12)}원)`
                      : "비교 가능한 상품이 하나예요"}
                  </Text>
                </VStack>
              </Card>
            ) : (
              <Card elevation="low" padding={5}>
                <VStack gap={1}>
                  <Text as="p" weight="bold">이 조건에서는 대상 상품이 없어요</Text>
                  <Text as="p" size="sm" color="secondary">
                    소득이나 보증금이 상품별 기준을 넘었어요. 아래 표에서 어느 조건이 걸렸는지 확인해 보세요.
                  </Text>
                </VStack>
              </Card>
            )}

            {/* 비교 표 */}
            <Card elevation="low" padding={5}>
              <Heading level={2} className="mb-3">상품별 비교</Heading>
              {/* 휴대폰: 상품마다 카드로 — 520px 표는 계산을 돌리면 오른쪽 열이 잘렸다 */}
              <ul className="space-y-2 sm:hidden">
                {result.results.map((r) => (
                  <li
                    key={r.id}
                    className={`rounded-[var(--r-md)] border p-3 ${
                      result.best?.id === r.id ? "border-[var(--accent-border)] bg-[var(--accent-soft)]" : "border-[var(--border)]"
                    }`}
                  >
                    <p className={`text-[14px] font-semibold ${r.eligible ? "text-[var(--text)]" : "text-[var(--text-subtle)]"}`}>
                      {r.name}
                      {result.best?.id === r.id && <span className="ml-1.5 align-middle"><Badge variant="info" label="유리" /></span>}
                    </p>
                    {!r.eligible && <p className="mt-0.5 text-[12.5px] text-[var(--text-subtle)]">{r.reason}</p>}
                    <dl className="mt-2 grid grid-cols-3 gap-2 text-[13px]">
                      <div>
                        <dt className="text-[12px] text-[var(--text-subtle)]">한도</dt>
                        <dd className="mt-0.5 font-semibold text-[var(--text)]">{r.eligible ? eok(r.limit) : "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-[12px] text-[var(--text-subtle)]">금리</dt>
                        <dd className="mt-0.5 font-semibold text-[var(--text)]">{r.eligible ? `연 ${r.rate}%` : "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-[12px] text-[var(--text-subtle)]">월 이자</dt>
                        <dd className={`mt-0.5 font-semibold ${result.best?.id === r.id ? "text-[var(--accent-dark)]" : "text-[var(--text)]"}`}>
                          {r.eligible ? `${fmt(r.monthlyInterest)}원` : "—"}
                        </dd>
                      </div>
                    </dl>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto sm:block">
                <Table className="w-full min-w-[520px] text-xs">
                  <TableHeader>
                    <TableRow className="text-[var(--text-muted)]">
                      <TableHeaderCell className="py-1.5 pr-2 text-left font-semibold">상품</TableHeaderCell>
                      <TableHeaderCell className="py-1.5 pr-2 text-right font-semibold">한도</TableHeaderCell>
                      <TableHeaderCell className="py-1.5 pr-2 text-right font-semibold">금리</TableHeaderCell>
                      <TableHeaderCell className="py-1.5 text-right font-semibold">월 이자</TableHeaderCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-[var(--border)]">
                    {result.results.map((r) => (
                      <TableRow key={r.id} className={result.best?.id === r.id ? "bg-[var(--accent-soft)]" : ""}>
                        <TableCell className="py-2 pr-2 align-top">
                          <span className={`font-semibold ${r.eligible ? "text-[var(--text)]" : "text-[var(--text-subtle)]"}`}>{r.name}</span>
                          {!r.eligible && <span className="mt-0.5 block text-[13px] text-[var(--text-subtle)]">{r.reason}</span>}
                        </TableCell>
                        <TableCell className="py-2 pr-2 text-right align-top font-medium text-[var(--text-muted)]">
                          {r.eligible ? eok(r.limit) : "—"}
                        </TableCell>
                        <TableCell className="py-2 pr-2 text-right align-top font-medium text-[var(--text-muted)]">
                          {r.eligible ? `연 ${r.rate}%` : "—"}
                        </TableCell>
                        <TableCell className={`py-2 text-right align-top font-semibold ${result.best?.id === r.id ? "text-[var(--accent-dark)]" : "text-[var(--text)]"}`}>
                          {r.eligible ? `${fmt(r.monthlyInterest)}원` : "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Text as="p" size="sm" color="secondary" className="mt-2">
                한도는 호당 한도와 보증금의 70~80% 중 작은 금액이에요. 월 이자는 만기일시상환(이자만 납부) 기준이에요.
              </Text>
            </Card>

            {result.best && (
              <Banner status="info" title="신청 전에 확인하세요" collapsible={false}>
                <VStack gap={1}>
                  <Text as="p" size="sm">• 신규 계약은 잔금일·전입일 중 빠른 날부터 3개월 안에 신청해야 해요.</Text>
                  <Text as="p" size="sm">• 우대금리를 받으면 최대 0.5%p까지 낮아져요 (수급·차상위·한부모 1.0%p, 다자녀 0.7%p).</Text>
                  <Text as="p" size="sm">• 실제 한도·금리는 수탁은행 심사로 정해져요. 이 계산은 참고용이에요.</Text>
                </VStack>
              </Banner>
            )}

            <HStack gap={2} wrap="wrap">
              <Button href="/compare/jeonse-loan" label="버팀목 vs 신생아 특례 비교 →" />
              <Button href="/guide/jeonse-home" label="전세·내집마련 준비 패키지 →" />
            </HStack>
          </VStack>
        )}

        {/* 계산 전(첫 화면)에도 지원사업 링크를 그려 둔다 — JS 없는 크롤러가 읽을 수 있게 */}
        <CalcNextSteps items={nextSteps} calc="jeonse-loan" ready={calculated} />

        <div className="mt-6 text-center">
          <Button
            variant="ghost"
            href="https://nhuf.molit.go.kr"
            target="_blank"
            rel="noopener noreferrer"
            label="주택도시기금에서 한도·금리 확인·신청 →"
          />
        </div>
      </div>
    </div>
  );
}
