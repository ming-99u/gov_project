"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import CalcIcon from "@/components/CalcIcon";
import type { CalcNextStep } from "@/lib/detail-blocks";
import CalcNextSteps from "@/components/CalcNextSteps";
import { track } from "@/lib/track";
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

  const field = "w-full rounded-[var(--r-md)] border border-[var(--border)] px-4 py-3 pr-10 text-right text-sm font-semibold text-[var(--text)] transition-all focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20";

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="mx-auto max-w-2xl px-4 py-10">

        {/* 헤더 */}
        <div className="mb-6">
          <Link href="/calculator" className="mb-4 inline-flex items-center gap-1 text-xs text-[var(--text-subtle)] transition-colors hover:text-[var(--text)]">
            <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            계산기 목록
          </Link>
          <div className="mb-2 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-[var(--r-md)] bg-[var(--accent-soft)] text-[var(--accent-dark)]">
              <CalcIcon name="basic-pension" className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-[var(--text)]">기초연금 모의계산기</h1>
              <p className="text-xs text-[var(--text-subtle)]">
                {rules.year}년 기준 · 단독 최대 {fmt(rules.baseAmount)}원 · 부부 {fmt(rules.baseAmount * rules.coupleRate * 2)}원
              </p>
            </div>
          </div>
        </div>

        {/* 조건 안내 */}
        <div className="mb-4 space-y-1 rounded-[var(--r-lg)] border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4 text-xs text-[var(--text)]">
          <p className="font-semibold text-[var(--text)]">받을 수 있는 조건</p>
          <p>① 만 65세 이상 (생일이 속한 달의 1개월 전부터 신청 가능)</p>
          <p>② 소득인정액이 선정기준액 이하 — 단독 {man(rules.selectSingle)}, 부부 {man(rules.selectCouple)}</p>
          <p>③ 공무원·군인·사립학교교직원 연금 수급자와 그 배우자는 제외돼요</p>
        </div>

        {/* 입력 카드 */}
        <div className="space-y-5 rounded-[var(--r-lg)] border border-[var(--border)] bg-white p-6 shadow-xs">

          {/* 가구유형 */}
          <div>
            <label className="mb-2 block text-xs font-semibold text-[var(--text)]">가구유형</label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { v: "single" as const, label: "단독가구" },
                { v: "couple" as const, label: "부부가구 (둘 다 수급)" },
              ].map((o) => (
                <button
                  key={o.v}
                  onClick={() => { setHousehold(o.v); setCalculated(false); }}
                  aria-pressed={household === o.v}
                  className={`rounded-[var(--r-md)] border py-2.5 text-xs font-semibold transition-all ${
                    household === o.v
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"
                      : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:border-[var(--accent-border)]"
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          {/* 소득 */}
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              { label: "월 근로소득", value: work, set: setWork, ph: "0", hint: "일해서 버는 돈" },
              { label: "국민연금 월 수령액", value: national, set: setNational, ph: "0", hint: "받고 있다면" },
              { label: "그 밖의 월 소득", value: other, set: setOther, ph: "0", hint: "사업·이자·임대" },
            ].map((f) => (
              <div key={f.label}>
                <label className="mb-1 block text-xs font-semibold text-[var(--text)]">{f.label}</label>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={f.value}
                    onChange={(e) => { f.set(comma(e.target.value)); setCalculated(false); }}
                    placeholder={f.ph}
                    className={field}
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-[var(--text-subtle)]">원</span>
                </div>
                <p className="mt-1 text-[13px] text-[var(--text-subtle)]">{f.hint}</p>
              </div>
            ))}
          </div>

          {/* 재산 */}
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              { label: "일반재산", value: general, set: setGeneral, ph: "예: 300,000,000", hint: "주택·전세보증금·토지" },
              { label: "금융재산", value: financial, set: setFinancial, ph: "예: 30,000,000", hint: "예금·주식·보험" },
              { label: "부채", value: debt, set: setDebt, ph: "0", hint: "대출 잔액" },
            ].map((f) => (
              <div key={f.label}>
                <label className="mb-1 block text-xs font-semibold text-[var(--text)]">{f.label}</label>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={f.value}
                    onChange={(e) => { f.set(comma(e.target.value)); setCalculated(false); }}
                    placeholder={f.ph}
                    className={field}
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-[var(--text-subtle)]">원</span>
                </div>
                <p className="mt-1 text-[13px] text-[var(--text-subtle)]">{f.hint}</p>
              </div>
            ))}
          </div>
          <p className="text-[13px] text-[var(--text-subtle)]">
            재산은 시세가 아니라 공시가격(시가표준액) 기준이에요. 금융재산은 2,000만 원까지 빼고 계산해요.
          </p>

          {/* 지역 */}
          <div>
            <label className="mb-2 block text-xs font-semibold text-[var(--text)]">거주 지역</label>
            <div className="grid grid-cols-3 gap-2">
              {AREAS.map((a) => (
                <button
                  key={a.v}
                  onClick={() => { setArea(a.v); setCalculated(false); }}
                  aria-pressed={area === a.v}
                  className={`rounded-[var(--r-md)] border py-2.5 text-xs font-semibold transition-all ${
                    area === a.v
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"
                      : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:border-[var(--accent-border)]"
                  }`}
                >
                  {a.label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[13px] text-[var(--text-subtle)]">
              {AREAS.find((a) => a.v === area)?.hint} · 기본재산액 {man(rules.baseProperty[area])}을 빼요
            </p>
          </div>

          <button
            onClick={() => { setCalculated(true); track("calc_submit", { calc: "basic-pension" }); }}
            className="w-full rounded-[var(--r-md)] bg-[var(--accent)] py-3.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[var(--accent-dark)] disabled:bg-[var(--surface-muted)] disabled:text-[var(--text-subtle)]"
          >
            기초연금 계산하기
          </button>
        </div>

        {/* 결과 */}
        {calculated && (
          <div className="mt-4 space-y-3">
            {result.eligible ? (
              <>
                <div className="rounded-[var(--r-lg)] bg-[var(--accent)] p-6 text-white">
                  <p className="mb-1 text-xs font-medium text-white/70">
                    {household === "couple" ? "두 분 합계 예상 월 수령액" : "예상 월 수령액"}
                  </p>
                  <p className="mb-1 text-3xl font-extrabold">{fmt(result.monthlyTotal)}원</p>
                  <p className="text-xs text-white/80">
                    {household === "couple"
                      ? `1인 ${fmt(result.monthlyEach)}원 × 2명 · 부부 20% 감액 반영`
                      : `연 ${fmt(result.yearly)}원 · 선정기준액의 ${result.ratio.toFixed(1)}%`}
                  </p>
                </div>

                <div className="space-y-3 rounded-[var(--r-lg)] border border-[var(--border)] bg-white p-5 shadow-xs">
                  <h2 className="text-sm font-bold text-[var(--text)]">소득인정액 계산</h2>
                  {[
                    { label: "소득평가액 (근로소득의 70% + 기타소득)", value: `${fmt(result.workAssessed + toNum(national) + toNum(other))}원` },
                    { label: "재산의 월 소득환산액", value: `${fmt(result.propertyConverted)}원` },
                    { label: "소득인정액", value: `${fmt(result.assessed)}원`, highlight: true },
                    { label: "선정기준액", value: `${fmt(result.select)}원` },
                  ].map((row) => (
                    <div key={row.label} className={`flex items-center justify-between gap-3 py-1.5 ${row.highlight ? "border-t border-[var(--border)] pt-3" : ""}`}>
                      <span className={`text-sm ${row.highlight ? "font-bold text-[var(--text)]" : "text-[var(--text-muted)]"}`}>{row.label}</span>
                      <span className={`shrink-0 text-sm font-semibold ${row.highlight ? "text-[var(--accent-dark)]" : "text-[var(--text)]"}`}>{row.value}</span>
                    </div>
                  ))}
                </div>

                <div className="space-y-3 rounded-[var(--r-lg)] border border-[var(--border)] bg-white p-5 shadow-xs">
                  <h2 className="text-sm font-bold text-[var(--text)]">지급액 계산</h2>
                  {[
                    { label: household === "couple" ? "1인 기준금액 (부부 20% 감액)" : "기준연금액", value: `${fmt(result.base)}원` },
                    { label: "소득역전방지 조정", value: result.antiInversion ? "적용됨" : "해당 없음" },
                    { label: "최종 월 수령액", value: `${fmt(result.monthlyEach)}원`, highlight: true },
                  ].map((row) => (
                    <div key={row.label} className={`flex items-center justify-between gap-3 py-1.5 ${row.highlight ? "border-t border-[var(--border)] pt-3" : ""}`}>
                      <span className={`text-sm ${row.highlight ? "font-bold text-[var(--text)]" : "text-[var(--text-muted)]"}`}>{row.label}</span>
                      <span className={`shrink-0 text-sm font-semibold ${row.highlight ? "text-[var(--accent-dark)]" : "text-[var(--text)]"}`}>{row.value}</span>
                    </div>
                  ))}
                  {result.antiInversion && (
                    <p className="rounded-[var(--r-sm)] bg-[var(--surface-subtle)] p-3 text-[13px] text-[var(--text-muted)]">
                      소득인정액과 기초연금을 합쳐도 선정기준액을 넘지 않도록 조정돼요. 재산이 많을수록 받는 금액이 줄어드는 이유예요.
                    </p>
                  )}
                </div>

                {result.pensionLinkRisk && (
                  <div className="space-y-1 rounded-[var(--r-md)] border border-[var(--danger-border)] bg-[var(--danger-soft)] p-4 text-xs text-[var(--danger)]">
                    <p className="font-semibold">국민연금 연계감액 가능성</p>
                    <p>
                      국민연금 월 수령액이 기준연금액의 150%({fmt(result.pensionLinkThreshold)}원)를 넘어요. 가입기간으로 정해지는
                      소득재분배급여금액(A급여)에 따라 기초연금이 더 줄어들 수 있어요. 국민연금공단(1355)에서 A급여를 확인해 보세요.
                    </p>
                  </div>
                )}

                <div className="space-y-1 rounded-[var(--r-md)] border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4 text-xs text-[var(--accent-dark)]">
                  <p className="font-semibold">참고사항</p>
                  <p>• 만 65세 생일이 속한 달의 1개월 전부터 주민센터·복지로·정부24에서 신청할 수 있어요.</p>
                  <p>• 소득·재산 조사 결과에 따라 실제 금액은 달라질 수 있어요. 이 계산은 참고용이에요.</p>
                  <p>• 부부가 둘 다 받으면 각자 20%씩 감액돼요 (2026년 1인 {fmt(result.base)}원).</p>
                </div>
              </>
            ) : (
              <div className="space-y-3 rounded-[var(--r-lg)] border border-[var(--border)] bg-white p-6 shadow-xs">
                <p className="text-sm font-bold text-[var(--text)]">소득인정액이 선정기준액을 넘어요</p>
                <p className="text-sm text-[var(--text-muted)]">
                  소득인정액 {fmt(result.assessed)}원이 {household === "couple" ? "부부" : "단독"} 선정기준액 {fmt(result.select)}원을{" "}
                  {fmt(result.assessed - result.select)}원 넘었어요. 재산을 줄이거나 소득이 낮아지면 다음 조사 때 대상이 될 수 있어요.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Link href="/calculator/welfare" className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--border)] bg-[var(--bg)] px-3.5 text-[14px] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]">
                    복지 자격 진단 →
                  </Link>
                  <Link href="/category/welfare" className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--border)] bg-[var(--bg)] px-3.5 text-[14px] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]">
                    생활·복지 지원 보기 →
                  </Link>
                </div>
              </div>
            )}
            <CalcNextSteps items={nextSteps} calc="basic-pension" />
          </div>
        )}

        <div className="mt-6 text-center">
          <a
            href="https://www.bokjiro.go.kr"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-dark)] hover:text-[var(--accent-dark)]"
          >
            복지로에서 기초연금 모의계산·신청 →
          </a>
        </div>
      </div>
    </div>
  );
}
