"use client";

import { useState } from "react";
import {
  CONDITION_GROUPS,
  CONDITION_LABELS,
  baseIncomeFor,
  incomeRatio,
  type ConditionKey,
} from "@/lib/eligibility";
import { SIDO_ALIASES } from "@/lib/regions";

export interface ProfileDraft {
  householdSize: number;
  birthYear: number | null;
  monthlyIncome: number | null;
  region: string | null;
  district: string | null;
  conditions: ConditionKey[];
}

const SIDO_LIST = Object.keys(SIDO_ALIASES);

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

  const toggle = (key: ConditionKey) =>
    set(
      "conditions",
      value.conditions.includes(key)
        ? value.conditions.filter((c) => c !== key)
        : [...value.conditions, key]
    );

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
          <label htmlFor="household" className="mb-1.5 block text-[12.5px] font-semibold text-[var(--text)]">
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
          <label htmlFor="birthYear" className="mb-1.5 block text-[12.5px] font-semibold text-[var(--text)]">
            출생연도
          </label>
          <input
            id="birthYear"
            type="number"
            inputMode="numeric"
            placeholder="1990"
            value={value.birthYear ?? ""}
            onChange={(e) =>
              set("birthYear", e.target.value === "" ? null : Number(e.target.value))
            }
            className="input px-3"
          />
        </div>
      </div>

      {/* 소득 */}
      <div>
        <div className="mb-1.5 flex items-baseline justify-between">
          <label htmlFor="income" className="text-[12.5px] font-semibold text-[var(--text)]">
            월 소득 <span className="font-normal text-[var(--text-subtle)]">(세전, 가구 합산)</span>
          </label>
          <button
            type="button"
            onClick={() => setShowIncomeHelp((v) => !v)}
            className="text-[11.5px] font-medium text-[var(--accent-dark)] underline underline-offset-2"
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
          <div className="mt-2 rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-[12px] leading-relaxed text-[var(--text-muted)]">
            건강보험료 납부확인서의 <b className="text-[var(--text)]">보수월액</b>이 가장 정확합니다.
            대략만 넣어도 되고, 비워두면 소득 조건이 있는 사업은 &quot;확인 필요&quot;로 표시됩니다.
          </div>
        )}

        {ratio !== null && (
          <p className="mt-2 text-[12px] text-[var(--text-muted)]">
            {value.householdSize}인 가구 기준 중위소득의{" "}
            <b className="figure-inline">{ratio}%</b>
            <span className="text-[var(--text-subtle)]">
              {" "}· 100% = {baseIncomeFor(value.householdSize).toLocaleString()}원
            </span>
          </p>
        )}
      </div>

      {/* 지역 */}
      <div>
        <label htmlFor="region" className="mb-1.5 block text-[12.5px] font-semibold text-[var(--text)]">
          거주 지역
        </label>
        <select
          id="region"
          value={value.region ?? ""}
          onChange={(e) => set("region", e.target.value || null)}
          className="input px-3"
        >
          <option value="">선택 안 함 (전국 사업만)</option>
          {SIDO_LIST.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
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
      </div>

      <div className="flex items-center gap-3 border-t border-[var(--border)] pt-5">
        <button type="submit" disabled={saving} className="btn btn-primary">
          {saving ? "저장 중…" : "조건 저장하고 결과 보기"}
        </button>
        <p className="text-[11.5px] leading-relaxed text-[var(--text-subtle)]">
          입력한 내용은 맞춤 결과와 알림에만 쓰입니다.
        </p>
      </div>
    </form>
  );
}
