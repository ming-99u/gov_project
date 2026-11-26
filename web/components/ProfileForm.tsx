"use client";

import { Button } from "@astryxdesign/core/Button";
import { useState } from "react";
import {
  CONDITION_GROUPS,
  CONDITION_LABELS,
  SENSITIVE_CONDITIONS,
  baseIncomeFor,
  hasSensitive,
  incomeRatio,
  type ConditionKey,
} from "@/lib/eligibility";
import Link from "next/link";
import { SIDO_LIST } from "@/lib/regions";
import { sigunguListFor } from "@/lib/sigungu";

export interface ProfileDraft {
  householdSize: number;
  birthDate: string | null;
  monthlyIncome: number | null;
  region: string | null;
  district: string | null;
  conditions: ConditionKey[];
  /** 건강 관련 조건(장애·임신·출산) 저장 별도 동의 — 없으면 그 조건은 빼고 저장·매칭 */
  sensitiveConsent?: boolean;
}


export default function ProfileForm({
  value,
  onChange,
  onSubmit,
  saving,
}: {
  value: ProfileDraft;
  onChange: (next: ProfileDraft) => void;
  onSubmit: () => void;
  saving?: boolean;
}) {
  const [showIncomeHelp, setShowIncomeHelp] = useState(false);
  const set = <K extends keyof ProfileDraft>(k: K, v: ProfileDraft[K]) =>
    onChange({ ...value, [k]: v });

  const toggle = (key: ConditionKey) => {
    const conditions = value.conditions.includes(key)
      ? value.conditions.filter((c) => c !== key)
      : [...value.conditions, key];
    // 건강 관련 조건을 모두 빼면 동의도 지운다 — 다음에 다시 고를 때 새로 동의받는다
    onChange({ ...value, conditions, ...(hasSensitive(conditions) ? {} : { sensitiveConsent: false }) });
  };

  const ratio =
    value.monthlyIncome !== null
      ? incomeRatio(value.monthlyIncome, value.householdSize)
      : null;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="space-y-7"
    >
      {/* 가구원 수 + 출생연도 */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="household" className="mb-1.5 block text-[13.5px] font-semibold text-[var(--text)]">
            가구원 수
          </label>
          <select
            id="household"
            value={value.householdSize}
            onChange={(e) => set("householdSize", Number(e.target.value))}
            className="input px-3"
          >
            {Array.from({ length: 8 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}인 가구
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="birthDate" className="mb-1.5 block text-[13.5px] font-semibold text-[var(--text)]">
            생년월일
          </label>
          {/* 달력 UI 를 직접 만들지 않는다. 사업 자격이 만 나이라 생일까지 있어야 경계가 정확하다 */}
          <input
            id="birthDate"
            type="date"
            max={new Date().toISOString().slice(0, 10)}
            value={value.birthDate ?? ""}
            onChange={(e) => set("birthDate", e.target.value === "" ? null : e.target.value)}
            className="input px-3"
          />
        </div>
      </div>

      {/* 소득 */}
      <div>
        <div className="mb-1.5 flex items-baseline justify-between">
          <label htmlFor="income" className="text-[13.5px] font-semibold text-[var(--text)]">
            월 소득 <span className="font-normal text-[var(--text-subtle)]">(세전, 가구 합산)</span>
          </label>
          <button
            type="button"
            onClick={() => setShowIncomeHelp((v) => !v)}
            className="text-[13px] font-medium text-[var(--accent-dark)] underline underline-offset-2"
          >
            모르겠어요
          </button>
        </div>
        <input
          id="income"
          type="number"
          inputMode="numeric"
          placeholder="3000000"
          value={value.monthlyIncome ?? ""}
          onChange={(e) =>
            set("monthlyIncome", e.target.value === "" ? null : Number(e.target.value))
          }
          className="input px-3"
        />

        {showIncomeHelp && (
          <div className="mt-2 rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-[13px] leading-relaxed text-[var(--text-muted)]">
            건강보험료 납부확인서의 <b className="text-[var(--text)]">보수월액</b>이 가장 정확합니다.
            대략만 넣어도 되고, 비워두면 소득 조건이 있는 사업은 &quot;확인 필요&quot;로 표시됩니다.
          </div>
        )}

        {ratio !== null && (
          <p className="mt-2 text-[13px] text-[var(--text-muted)]">
            {value.householdSize}인 가구 기준 중위소득의{" "}
            <b className="figure-inline">{ratio}%</b>
            <span className="text-[var(--text-subtle)]">
              {" "}· 100% = {baseIncomeFor(value.householdSize).toLocaleString()}원
            </span>
          </p>
        )}
      </div>

      {/* 지역 — 시도를 고르면 시·군·구가 열린다. 자격 추출 규칙이 시도까지만 담으므로,
          시군구 사업(강서구·성동구·충주시…)의 거주 요건은 여기서 받은 값으로 비교한다 */}
      <div>
        <label htmlFor="region" className="mb-1.5 block text-[13.5px] font-semibold text-[var(--text)]">
          거주 지역
        </label>
        <div className="grid grid-cols-2 gap-3">
          <select
            id="region"
            value={value.region ?? ""}
            onChange={(e) => onChange({ ...value, region: e.target.value || null, district: null })}
            className="input px-3"
          >
            <option value="">선택 안 함 (지역 상관없이 보기)</option>
            {SIDO_LIST.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            id="district"
            aria-label="거주 시·군·구"
            value={value.district ?? ""}
            onChange={(e) => set("district", e.target.value || null)}
            disabled={!value.region}
            className="input px-3 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <option value="">
              {value.region ? "시·군·구 선택 (선택)" : "시·군·구 (시도 먼저)"}
            </option>
            {value.region &&
              sigunguListFor(value.region).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
          </select>
        </div>
        {value.region && (
          <p className="mt-2 text-[13px] leading-relaxed text-[var(--text-muted)]">
            시·군·구 사업은 그 지역 거주자가 대상이에요. 비워두면 그런 사업은 &quot;확인 필요&quot;로
            남습니다.
          </p>
        )}
      </div>

      {/* 조건 */}
      <div className="space-y-4">
        {CONDITION_GROUPS.map((group) => (
          <fieldset key={group.title}>
            <legend className="rule-label mb-2.5 w-full">{group.title}</legend>
            <div className="flex flex-wrap gap-1.5">
              {group.keys.map((key) => {
                const on = value.conditions.includes(key);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggle(key)}
                    aria-pressed={on}
                    className="chip"
                  >
                    {CONDITION_LABELS[key]}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}

        {/* 민감정보 별도 동의 — 건강 관련 조건을 골랐을 때만 */}
        {hasSensitive(value.conditions) && (
          <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-3.5">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={!!value.sensitiveConsent}
                onChange={(e) => set("sensitiveConsent", e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
              />
              <span className="text-[13.5px] leading-relaxed text-[var(--text)]">
                <strong>(선택) 민감정보 처리에 동의해요.</strong>{" "}
                {value.conditions
                  .filter((c) => SENSITIVE_CONDITIONS.includes(c))
                  .map((c) => `'${CONDITION_LABELS[c]}'`)
                  .join("·")}
                은(는) 건강 관련 정보예요. 맞는 지원사업을 고르고 알림을 보내는 데만 쓰고, 다른 곳에 주지 않으며, 조건에서 빼거나 탈퇴하면 바로 지워요.{" "}
                <Link href="/privacy" className="underline">개인정보처리방침</Link>
              </span>
            </label>
            {!value.sensitiveConsent && (
              <p className="mt-2 pl-6 text-[13px] text-[var(--text-muted)]">
                동의하지 않아도 괜찮아요. 이 조건만 빼고 결과를 보여 드려요.
              </p>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 border-t border-[var(--border)] pt-5">
        <Button label={saving ? "저장 중…" : "조건 저장하고 결과 보기"} variant="primary" type="submit" isDisabled={saving} />
        <p className="text-[13px] leading-relaxed text-[var(--text-subtle)]">
          입력한 내용은 맞춤 결과와 알림에만 쓰입니다.
        </p>
      </div>
    </form>
  );
}
