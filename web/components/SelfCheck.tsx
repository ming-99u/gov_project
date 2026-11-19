"use client";

/**
 * 내 조건 3초 자가진단 — 공고의 핵심 조건을 예/아니오로 답하면 바로 가능성을 보여 준다.
 *
 * 문항은 서버가 programs.self_check_items → guide.checklist → elig_* → target 순으로 골라 넘긴다
 * (lib/detail-blocks.ts). 여기서는 답만 받는다 — 저장하지 않는다(개인 조건을 DB 에 남기지 않는다).
 */
import { useMemo, useState } from "react";
import { verdictFor, type SelfCheckAnswer, type SelfCheckItem } from "@/lib/detail-blocks";
import { track } from "@/lib/track";

const LEVEL_STYLE: Record<string, { bg: string; border: string; text: string }> = {
  high: { bg: "var(--accent-soft)", border: "var(--accent-border)", text: "var(--accent-dark)" },
  check: { bg: "#fdf6e3", border: "#f0d9a8", text: "#8a6100" },
  low: { bg: "var(--surface-subtle)", border: "var(--border)", text: "var(--text-muted)" },
};

export default function SelfCheck({
  items,
  mode,
  slug,
}: {
  items: SelfCheckItem[];
  mode: "all" | "any";
  slug: string;
}) {
  const [answers, setAnswers] = useState<SelfCheckAnswer[]>(() => items.map(() => null));

  const verdict = useMemo(() => verdictFor(answers, mode), [answers, mode]);
  const answered = answers.filter((a) => a !== null).length;

  const answer = (i: number, value: "yes" | "no") => {
    setAnswers((prev) => {
      const next = [...prev];
      next[i] = prev[i] === value ? null : value;
      const done = next.filter((a) => a !== null).length;
      if (done === next.length) track("self_check_done", { slug, mode });
      return next;
    });
  };

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-white p-6 shadow-xs" aria-labelledby="selfcheck">
      <h2 id="selfcheck" className="text-base font-semibold text-[var(--text)]">
        내 조건, 3초 만에 확인해 보세요
      </h2>
      <p className="mt-1 text-[13.5px] text-[var(--text-subtle)]">
        {mode === "any" ? "이 중 하나라도 해당하면 신청할 수 있어요." : "아래 조건에 모두 해당하면 신청할 수 있어요."}{" "}
        답한 내용은 저장하지 않아요.
      </p>

      <ul className="mt-4 divide-y divide-[var(--border)]">
        {items.map((item, i) => {
          const value = answers[i];
          return (
            <li key={`${item.question}-${i}`} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 text-[14.5px] leading-relaxed text-[var(--text)]">
                <span className="mr-1.5 text-[13px] font-bold text-[var(--text-subtle)]">{i + 1}.</span>
                {item.question}
                {item.hint && <span className="mt-0.5 block text-[13px] text-[var(--text-subtle)]">{item.hint}</span>}
              </div>
              <div className="flex shrink-0 gap-1.5">
                {(["yes", "no"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => answer(i, v)}
                    aria-pressed={value === v}
                    className={`min-h-[44px] min-w-[64px] rounded-xl border px-3 text-[14px] font-semibold transition-colors ${
                      value === v
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"
                        : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    {v === "yes" ? "예" : "아니오"}
                  </button>
                ))}
              </div>
            </li>
          );
        })}
      </ul>

      <div aria-live="polite" className="mt-3">
        {verdict ? (
          <div
            className="rounded-xl border p-4"
            style={{ backgroundColor: LEVEL_STYLE[verdict.level].bg, borderColor: LEVEL_STYLE[verdict.level].border }}
          >
            <p className="text-sm font-bold" style={{ color: LEVEL_STYLE[verdict.level].text }}>
              {verdict.title}
            </p>
            <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--text-muted)]">{verdict.detail}</p>
            {verdict.missed.length > 0 && (
              <ul className="mt-2 space-y-1 text-[13px] text-[var(--text-muted)]">
                {verdict.missed.slice(0, 3).map((i) => (
                  <li key={i}>· 아니오로 답한 항목: {items[i].question}</li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <p className="text-[13px] text-[var(--text-subtle)]">답한 항목 {answered}/{items.length}</p>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[13px] text-[var(--text-subtle)]">
        <span>답한 항목 {answered}/{items.length} · 최종 자격은 담당 기관 심사로 정해져요.</span>
        {answered > 0 && (
          <button
            type="button"
            onClick={() => setAnswers(items.map(() => null))}
            className="min-h-[44px] px-1 underline underline-offset-2 hover:text-[var(--text)]"
          >
            다시 답하기
          </button>
        )}
      </div>
    </section>
  );
}
