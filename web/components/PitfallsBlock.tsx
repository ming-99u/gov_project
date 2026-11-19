/**
 * 자주 막히는 함정 · 탈락 사유 TOP 3.
 *
 * 1순위는 programs.pitfalls (2차 가공이 채운 칸), 없으면 guide.mistakes 를 같은 모양으로 보여 준다
 * (lib/detail-blocks.ts 의 fallback). 둘 다 없으면 이 블록 자체를 그리지 않는다 — 빈 칸보다 없는 편이 낫다.
 */
import type { Pitfall } from "@/lib/detail-blocks";

export default function PitfallsBlock({
  pitfalls,
  source,
  color,
}: {
  pitfalls: Pitfall[];
  source: "db" | "guide" | "none";
  color: string;
}) {
  if (!pitfalls.length) return null;
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-white p-6 shadow-xs" aria-labelledby="pitfalls">
      <h2 id="pitfalls" className="mb-1 flex items-center gap-2 text-base font-semibold text-[var(--text)]">
        <span aria-hidden="true" className="inline-block h-4 w-0.5 rounded-full" style={{ backgroundColor: color }} />
        자주 막히는 함정 · 탈락 사유 TOP {pitfalls.length}
      </h2>
      <p className="mb-3 text-[13px] text-[var(--text-subtle)]">
        {source === "db" ? "공고 조건을 잘못 읽어 떨어지는 경우를 먼저 모았어요." : "공고 원문에서 확인한, 놓치면 지원받기 어려운 조건이에요."}
      </p>
      <ol className="space-y-2.5">
        {pitfalls.map((p, i) => (
          <li key={`${p.title}-${i}`} className="flex gap-3 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3.5 py-3">
            <span className="mt-0.5 shrink-0 rounded-full bg-white/70 px-2 py-0.5 text-[12px] font-bold text-[var(--danger)]">
              {i + 1}
            </span>
            <div className="min-w-0 text-sm leading-relaxed">
              <p className="font-semibold text-[var(--text)]">{p.title}</p>
              {p.detail && <p className="mt-0.5 text-[var(--text-muted)]">{p.detail}</p>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
