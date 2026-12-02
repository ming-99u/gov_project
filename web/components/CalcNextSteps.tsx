/**
 * 계산기 결과 바로 아래 — "방금 조건으로 확인해 볼 만한 지원사업 · 준비서류".
 *
 * 값은 서버(계산기 page.tsx)가 lib/calc-next-steps.ts 로 읽어 prop 으로 준다. 계산기 클라이언트 컴포넌트가
 * 결과를 보여 준 직후 이 카드를 같이 그리므로, 계산 → 신청·서류로 끊기지 않고 이어진다.
 * 접수 중인 사업이 없으면 아무것도 그리지 않는다 (빈 섹션 금지).
 */
import Link from "next/link";
import { Card } from "@astryxdesign/core/Card";
import { Button } from "@astryxdesign/core/Button";
import { Badge } from "@astryxdesign/core/Badge";
import { Heading } from "@astryxdesign/core/Heading";
import type { CalcNextStep } from "@/lib/detail-blocks";

export default function CalcNextSteps({
  items,
  calc,
  ready = true,
}: {
  items: CalcNextStep[];
  /** GA 이벤트 구분용 계산기 slug */
  calc: string;
  /** 계산 결과가 나온 뒤인지 — 아니면 첫 화면에서도 읽히도록 중립 문구를 쓴다 */
  ready?: boolean;
}) {
  if (!items.length) return null;
  return (
    <section aria-labelledby={`calc-next-${calc}`}>
      <Card elevation="low" padding={5}>
      <Heading level={2} id={`calc-next-${calc}`}>
        {ready ? "방금 조건으로 확인해 볼 만한 지원사업 · 준비서류" : "이 계산기와 함께 보면 좋은 지원사업 · 준비서류"}
      </Heading>
      <p className="mt-1 text-[13px] text-[var(--text-subtle)]">
        {ready
          ? "지금 접수 중인 사업만 골랐어요. 마감이 가까운 순서예요."
          : "지금 접수 중인 사업만 골랐어요. 계산 결과가 나오면 방금 조건으로 다시 확인해 보세요."}
      </p>

      <ul className="mt-3 space-y-2.5">
        {items.map((p) => {
          const days = p.dday.startsWith("D-") ? Number(p.dday.slice(2)) : null;
          const soon = !p.closed && days !== null && days <= 7;
          return (
          <li key={p.slug}>
            <Card variant="muted" padding={3}>
            <div className="flex items-start justify-between gap-2">
              <Link
                href={`/post/${encodeURIComponent(p.slug)}`}
                className="min-w-0 text-[14.5px] font-semibold leading-snug text-[var(--text)] underline-offset-2 hover:underline"
              >
                {p.name}
              </Link>
              <span className="shrink-0"><Badge variant={soon ? "error" : "neutral"} label={p.dday} /></span>
            </div>
            {p.amount && <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-[var(--text-muted)]">{p.amount}</p>}
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-[var(--text-subtle)]">
              <span>{p.deadlineText}</span>
              {p.docs.length > 0 && (
                <span className="text-[var(--text-muted)]">
                  · 준비서류: {p.docs.join(", ")}
                  {p.docs.length >= 3 ? " 등" : ""}
                </span>
              )}
            </div>
            </Card>
          </li>
          );
        })}
      </ul>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button href="/me" label="내 조건 저장하고 맞춤으로 보기 →" />
      </div>
      </Card>
    </section>
  );
}
