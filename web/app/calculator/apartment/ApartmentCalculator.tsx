"use client";

import { useState, useMemo } from "react";
import { Card } from "@astryxdesign/core/Card";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Divider } from "@astryxdesign/core/Divider";
import { Badge } from "@astryxdesign/core/Badge";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import CalcIcon from "@/components/CalcIcon";
import type { CalcNextStep } from "@/lib/detail-blocks";
import CalcNextSteps from "@/components/CalcNextSteps";

// ── 무주택 기간 점수 (최대 32점) ──────────────────────────
function getNoHomePt(years: number, isUnder30Unmarried: boolean): number {
  if (isUnder30Unmarried) return 0;
  if (years < 1)  return 2;
  const pts = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32];
  const idx = Math.min(Math.floor(years), 15);
  return pts[idx];
}

// ── 부양가족 수 점수 (최대 35점) ──────────────────────────
function getDependentPt(count: number): number {
  return Math.min(count + 1, 6) * 5;
}

// ── 청약통장 가입기간 점수 (최대 17점) ────────────────────
function getSavingPt(years: number): number {
  if (years < 0.5) return 1;
  if (years < 1)   return 2;
  return Math.min(Math.floor(years) + 2, 17);
}

// ── 점수 등급 ─────────────────────────────────────────────
function getGrade(score: number): { label: string; color: string; desc: string } {
  if (score >= 70) return { label: "매우 높음", color: "#059669", desc: "서울 주요 단지도 도전 가능한 수준입니다" };
  if (score >= 55) return { label: "높음",     color: "#0891b2", desc: "수도권 중·대형 단지 당첨 가능성이 있습니다" };
  if (score >= 40) return { label: "보통",     color: "#d97706", desc: "지방 또는 비인기 지역 도전을 추천합니다" };
  return            { label: "낮음",     color: "#dc2626", desc: "가점을 더 쌓은 후 청약을 고려해보세요" };
}

export default function ApartmentCalculator({ nextSteps }: { nextSteps: CalcNextStep[] }) {
  // 무주택
  const [noHomeYears,  setNoHomeYears]  = useState("");
  const [isUnder30,    setIsUnder30]    = useState(false);
  // 부양가족
  const [dependents,   setDependents]   = useState(0);
  // 청약통장
  const [savingYears,  setSavingYears]  = useState("");
  const [savingMonths, setSavingMonths] = useState("");


  const touched = noHomeYears !== "" || savingYears !== "" || savingMonths !== "" || dependents > 0 || isUnder30;

  const result = useMemo(() => {
    const nhYears  = Number(noHomeYears  || 0);
    const svYears  = Number(savingYears  || 0) + Number(savingMonths || 0) / 12;

    const noHomePt   = getNoHomePt(nhYears, isUnder30);
    const dependentPt = getDependentPt(dependents);
    const savingPt   = getSavingPt(svYears);
    const total      = noHomePt + dependentPt + savingPt;
    const grade      = getGrade(total);

    return { noHomePt, dependentPt, savingPt, total, grade };
  }, [noHomeYears, isUnder30, dependents, savingYears, savingMonths]);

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
              <CalcIcon name="apartment" className="h-5 w-5" />
            </div>
            <VStack gap={0.5}>
              <Heading level={1}>청약 가점 계산기</Heading>
              <Text as="p" size="sm" color="secondary">
                가점제 84점 만점 기준
              </Text>
            </VStack>
          </HStack>
        </VStack>

        {/* 실시간 결과 미리보기 */}
        <Card variant="blue" padding={5} className="mb-4">
          <VStack gap={2}>
            <HStack justify="between" align="end">
              <VStack gap={1}>
                <Text as="p" size="sm" color="secondary">내 청약 가점</Text>
                <Text as="p" size="4xl" weight="bold" color="accent">{result.total}<Text size="xl" weight="semibold" color="secondary"> / 84점</Text></Text>
              </VStack>
              <Badge
                variant={result.total >= 70 ? "success" : result.total >= 55 ? "info" : result.total >= 40 ? "warning" : "error"}
                label={result.grade.label}
              />
            </HStack>
            <Text as="p" size="sm">{result.grade.desc}</Text>
            <Divider />
            {/* 항목별 소계 */}
            <HStack gap={4} wrap="wrap">
              <Text size="sm" color="secondary">무주택 <Text size="sm" weight="bold" color="primary">{result.noHomePt}점</Text></Text>
              <Text size="sm" color="secondary">부양가족 <Text size="sm" weight="bold" color="primary">{result.dependentPt}점</Text></Text>
              <Text size="sm" color="secondary">청약통장 <Text size="sm" weight="bold" color="primary">{result.savingPt}점</Text></Text>
            </HStack>
          </VStack>
        </Card>

        {/* 입력 카드 */}
        <Card elevation="low" padding={5}>
          <VStack gap={6}>

            {/* 무주택 기간 */}
            <VStack gap={2}>
              <HStack justify="between" align="center">
                <Text size="sm" weight="semibold">
                  무주택 기간 <Text size="sm" color="secondary">(최대 32점)</Text>
                </Text>
                <Text weight="bold" color="accent">{result.noHomePt}점</Text>
              </HStack>
              <CheckboxInput label="만 30세 미만 미혼 (0점 고정)" value={isUnder30} onChange={setIsUnder30} />
              {!isUnder30 && (
                <TextInput
                  label="무주택 기간 (년)"
                  inputMode="numeric"
                  value={noHomeYears}
                  onChange={(v) => setNoHomeYears(v.replace(/[^0-9]/g, ""))}
                  placeholder="0"
                />
              )}
              <Text as="p" size="sm" color="secondary">만 30세 이상 또는 혼인한 경우 무주택 기간이 인정됩니다</Text>
            </VStack>

            {/* 부양가족 수 */}
            <VStack gap={2}>
              <HStack justify="between" align="center">
                <Text size="sm" weight="semibold">
                  부양가족 수 <Text size="sm" color="secondary">(최대 35점)</Text>
                </Text>
                <Text weight="bold" color="accent">{result.dependentPt}점</Text>
              </HStack>
              <HStack gap={3} align="center">
                <Button label="−" onClick={() => setDependents(Math.max(0, dependents - 1))} />
                <div className="flex-1 text-center">
                  <Text size="2xl" weight="bold">{dependents}</Text>
                  <Text size="sm" color="secondary"> 명</Text>
                </div>
                <Button label="+" onClick={() => setDependents(Math.min(6, dependents + 1))} />
              </HStack>
              <Text as="p" size="sm" color="secondary">배우자·직계존비속 중 주민등록표 등본에 등재된 세대원 (본인 제외)</Text>
              {/* 가점표 미니 */}
              <div className="grid grid-cols-7 gap-1">
                {[0,1,2,3,4,5,6].map((n) => (
                  <div
                    key={n}
                    className={`text-center py-1.5 rounded-lg text-xs transition-all ${
                      dependents === n ? "bg-[var(--accent-soft)] text-[var(--accent-dark)] font-bold border border-[var(--accent-border)]" : "bg-[var(--bg)] text-[var(--text-muted)]"
                    }`}
                  >
                    <div className="font-semibold">{n}명</div>
                    <div className="text-[13px]">{getDependentPt(n)}pt</div>
                  </div>
                ))}
              </div>
            </VStack>

            {/* 청약통장 가입기간 */}
            <VStack gap={2}>
              <HStack justify="between" align="center">
                <Text size="sm" weight="semibold">
                  청약통장 가입기간 <Text size="sm" color="secondary">(최대 17점)</Text>
                </Text>
                <Text weight="bold" color="accent">{result.savingPt}점</Text>
              </HStack>
              <div className="grid grid-cols-2 gap-3">
                <TextInput
                  label="가입기간 (년)"
                  inputMode="numeric"
                  value={savingYears}
                  onChange={(v) => setSavingYears(v.replace(/[^0-9]/g, ""))}
                  placeholder="0"
                />
                <TextInput
                  label="가입기간 (개월)"
                  inputMode="numeric"
                  value={savingMonths}
                  onChange={(v) => setSavingMonths(v.replace(/[^0-9]/g, ""))}
                  placeholder="0"
                />
              </div>
            </VStack>
          </VStack>
        </Card>

        {/* 점수 상세 카드 */}
        <Card elevation="low" padding={5} className="mt-4">
          <Heading level={2} className="mb-3">항목별 점수</Heading>
          {[
            { label: "무주택 기간",       score: result.noHomePt,    max: 32, color: "#059669" },
            { label: "부양가족 수",       score: result.dependentPt, max: 35, color: "#0891b2" },
            { label: "청약통장 가입기간", score: result.savingPt,    max: 17, color: "#d97706" },
          ].map((item) => (
            <div key={item.label} className="mb-3">
              <div className="flex justify-between text-sm mb-1">
                <span className="text-[var(--text-muted)]">{item.label}</span>
                <span className="font-bold" style={{ color: item.color }}>{item.score} / {item.max}점</span>
              </div>
              <div className="h-2 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${(item.score / item.max) * 100}%`, backgroundColor: item.color }}
                />
              </div>
            </div>
          ))}
          <Divider />
          <HStack justify="between" className="mt-3">
            <Text size="sm" weight="bold">합계</Text>
            <span className="text-sm font-bold" style={{ color: result.grade.color }}>{result.total} / 84점</span>
          </HStack>
        </Card>

        {/* 지역별 당첨 커트라인 참고 */}
        <Card elevation="low" padding={5} className="mt-4">
          <Heading level={2} className="mb-3">지역별 평균 당첨 커트라인 (참고)</Heading>
          <div className="space-y-2 text-sm">
            {[
              { region: "서울 강남·서초·송파", range: "65~75점", color: "#dc2626" },
              { region: "서울 기타",           range: "55~68점", color: "#d97706" },
              { region: "경기·인천",           range: "45~60점", color: "#059669" },
              { region: "지방 광역시",          range: "35~55점", color: "#0891b2" },
              { region: "지방 기타",            range: "20~45점", color: "#6366f1" },
            ].map((row) => (
              <div key={row.region} className="flex justify-between items-center py-1.5 border-b border-[var(--border)] last:border-0">
                <span className="text-[var(--text-muted)]">{row.region}</span>
                <span className="font-semibold" style={{ color: row.color }}>{row.range}</span>
              </div>
            ))}
          </div>
          <Text as="p" size="sm" color="secondary" className="mt-2">※ 단지·면적·시기에 따라 크게 달라질 수 있습니다</Text>
        </Card>

        {/* 결과 아래 — 방금 점수 조건으로 확인해 볼 만한 지원사업·준비서류 (lib/calc-next-steps.ts) */}
        {touched && <div className="mt-4"><CalcNextSteps items={nextSteps} calc="apartment" /></div>}

        <div className="mt-6 text-center">
          <Button
            variant="ghost"
            href="https://www.applyhome.co.kr"
            target="_blank"
            rel="noopener noreferrer"
            label="청약홈에서 실제 공고 확인 →"
          />
        </div>
      </div>
    </div>
  );
}
