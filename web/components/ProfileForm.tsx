"use client";

import { Selector } from "@astryxdesign/core/Selector";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { Link as AxLink } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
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

  // 출생연도 — 생년월일 전체를 받던 자리를 연도만으로 바꿨다 (2026-12-04).
  // 복지 공고는 "1986~2007년 출생"처럼 연도로 적는 일이 흔하고, 날짜 선택기는 휴대폰에서 몇 번을 눌러야 했다.
  // 연도만 받으면 7월 1일생으로 보고 만 나이를 계산한다 — 경계에 걸리는 사업은 '확인 필요'로 남는다.
  const birthYear = value.birthDate ? Number(value.birthDate.slice(0, 4)) : null;
  const setBirthYear = (raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, 4);
    if (digits === "") {
      set("birthDate", null);
      return;
    }
    const year = Number(digits);
    const thisYear = new Date().getFullYear();
    // 네 자리가 다 차기 전에는 저장하지 않는다 — 치는 중에 19xx 로 읽히지 않게
    if (digits.length < 4 || year < 1900 || year > thisYear) return;
    set("birthDate", `${year}-07-01`);
  };
  // 소득은 만원 단위로 받고, 화면에는 쉼표를 넣어 보여 준다 (3000000 → 300 → 3,000,000원)
  const incomeMan = value.monthlyIncome === null ? "" : Math.round(value.monthlyIncome / 10000);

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
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <Selector
            label="가구원 수"
            presentation="adaptive"
            width="100%"
            options={Array.from({ length: 8 }, (_, i) => ({ value: String(i + 1), label: `${i + 1}인 가구` }))}
            value={String(value.householdSize)}
            onChange={(v) => v && set("householdSize", Number(v))}
          />
        </div>

        <div>
          {/* 출생연도만 — 생년월일 전체를 묻지 않는다. 연도만 넣으면 7월 1일생으로 보고 만 나이를 잡는다 */}
          <TextInput
            label="출생연도"
            width="100%"
            inputMode="numeric"
            placeholder="1993"
            value={birthYear === null ? "" : String(birthYear)}
            onChange={(v) => setBirthYear(v)}
          />
          <Text as="p" display="block" size="sm" color="secondary" className="mt-1">
            연도만 넣으면 나이 경계에 걸리는 사업은 &lsquo;확인 필요&rsquo;로 보여 드려요.
          </Text>
        </div>
      </div>

      {/* 소득 */}
      <div>
        <div className="flex items-end gap-2">
          <TextInput
            id="income"
            label="월 소득 (세전, 가구 합산) · 만원"
            inputMode="numeric"
            placeholder="300"
            value={incomeMan === "" ? "" : Number(incomeMan).toLocaleString()}
            // 만원 단위로 받는다 — 3,000,000원을 그대로 치면 자릿수를 세다 틀리기 쉬웠다.
            // 쉼표는 화면에만 넣고 저장은 원 단위(number)로 한다 (기존 저장 값·API 와 같은 모양).
            onChange={(v) => {
              const digits = v.replace(/\D/g, "");
              set("monthlyIncome", digits === "" ? null : Number(digits) * 10000);
            }}
            containerClassName="min-w-0 flex-1"
          />
          <Button label="모르겠어요" variant="ghost" onClick={() => setShowIncomeHelp((v) => !v)} />
        </div>

        {showIncomeHelp && (
          <Card variant="muted" padding={3} className="mt-2">
            <Text as="p" display="block" color="secondary">
              건강보험료 납부확인서의 <b className="text-[var(--text)]">보수월액</b>이 가장 정확합니다.
              만원 단위로 대략만 넣어도 되고, 비워두면 소득 조건이 있는 사업은 &quot;확인 필요&quot;로 표시됩니다.
              (예: 월 300만원 → 300)
            </Text>
          </Card>
        )}

        {ratio !== null && (
          <Text as="p" display="block" color="secondary" className="mt-2">
            {value.householdSize}인 가구 기준 중위소득의{" "}
            <b className="figure-inline">{ratio}%</b>
            {" "}· 100% = {baseIncomeFor(value.householdSize).toLocaleString()}원
          </Text>
        )}
      </div>

      {/* 지역 — 시도를 고르면 시·군·구가 열린다. 자격 추출 규칙이 시도까지만 담으므로,
          시군구 사업(강서구·성동구·충주시…)의 거주 요건은 여기서 받은 값으로 비교한다 */}
      <div>
        <label htmlFor="region" className="mb-1.5 block text-[13.5px] font-semibold text-[var(--text)]">
          거주 지역
        </label>
        <div className="grid grid-cols-2 gap-3">
          <Selector
            label="거주 시·도"
            isLabelHidden
            presentation="adaptive"
            width="100%"
            options={[{ value: "__none", label: "선택 안 함 (지역 상관없이 보기)" }, ...SIDO_LIST.map((x) => ({ value: x, label: x }))]}
            value={value.region ?? "__none"}
            onChange={(v) => onChange({ ...value, region: !v || v === "__none" ? null : v, district: null })}
          />

          <Selector
            label="거주 시·군·구"
            isLabelHidden
            presentation="adaptive"
            width="100%"
            isDisabled={!value.region}
            options={[{ value: "__none", label: value.region ? "시·군·구 선택 (선택)" : "시·군·구 (시도 먼저)" }, ...(value.region ? sigunguListFor(value.region).map((x) => ({ value: x, label: x })) : [])]}
            value={value.district ?? "__none"}
            onChange={(v) => set("district", !v || v === "__none" ? null : v)}
          />
        </div>
        {value.region && (
          <Text as="p" display="block" color="secondary" className="mt-2">
            시·군·구 사업은 그 지역 거주자가 대상이에요. 비워두면 그런 사업은 &quot;확인 필요&quot;로
            남습니다.
          </Text>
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
                  <ToggleButton key={key} label={CONDITION_LABELS[key]} isPressed={on} onPressedChange={() => toggle(key)} />
                );
              })}
            </div>
          </fieldset>
        ))}

        {/* 민감정보 별도 동의 — 건강 관련 조건을 골랐을 때만 */}
        {hasSensitive(value.conditions) && (
          <Card variant="muted" padding={3}>
            <CheckboxInput
              label="(선택) 민감정보 처리에 동의해요."
              description={`${value.conditions
                .filter((c) => SENSITIVE_CONDITIONS.includes(c))
                .map((c) => `'${CONDITION_LABELS[c]}'`)
                .join("·")}은(는) 건강 관련 정보예요. 맞는 지원사업을 고르고 알림을 보내는 데만 쓰고, 다른 곳에 주지 않으며, 조건에서 빼거나 탈퇴하면 바로 지워요.`}
              value={!!value.sensitiveConsent}
              onChange={(v) => set("sensitiveConsent", v)}
            />
            <Text as="p" display="block" className="mt-2 pl-6">
              <AxLink href="/privacy" hasUnderline color="secondary">개인정보처리방침</AxLink>
            </Text>
            {!value.sensitiveConsent && (
              <Text as="p" display="block" color="secondary" className="mt-2 pl-6">
                동의하지 않아도 괜찮아요. 이 조건만 빼고 결과를 보여 드려요.
              </Text>
            )}
          </Card>
        )}
      </div>

      <div className="flex items-center gap-3 border-t border-[var(--border)] pt-5">
        <Button label={saving ? "저장 중…" : "조건 저장하고 결과 보기"} variant="primary" type="submit" className="shrink-0" isDisabled={saving} />
        <Text as="p" display="block" color="secondary">
          입력한 내용은 맞춤 결과와 알림에만 쓰입니다.
        </Text>
      </div>
    </form>
  );
}
