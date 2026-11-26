import { Badge } from "@astryxdesign/core/Badge";
import Link from "next/link";
import { categoryLabel } from "@/lib/constants";
import type { CuratedProgram } from "@/lib/curated-programs";

/**
 * 가이드·비교 상세의 연결 지원사업 — programs 를 그때그때 읽은 값이라
 * 제목·모집상태(마감 D-day)·마감일이 gov_data 수집 결과를 따라간다.
 * (ProgramCard 처럼 찜·광고 없이 읽기만 하는 가벼운 목록)
 *
 * 목록이 비면 아무것도 그리지 않는다. 부모가 `related.length > 0` 로 감싸고 있지만,
 * DB 조회가 흔들려 0건이 된 날에도 제목·설명만 남은 빈 칸이 생기지 않도록 여기서도 막는다.
 *
 * 휴대폰(390·320px)에서는 오른쪽 마감 배지가 줄 폭을 다 먹어 사업명이 잘렸다.
 * 그래서 좁은 화면은 제목을 두 줄까지 두고, 배지는 짧은 라벨(deadlineBadge)만 쓴다.
 */
export default function CuratedProgramList({ items }: { items: CuratedProgram[] }) {
  if (!items.length) return null;
  return (
    <ul className="divide-y divide-[var(--border)]">
      {items.map((p) => {
        const urgent = p.days !== null && p.days >= 0 && p.days <= 7;
        const body = (
          <div className="flex items-center justify-between gap-2 py-3 sm:gap-3">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold" style={{ color: "var(--text-subtle)" }}>
                {categoryLabel(p.category)}
              </p>
              <p className="line-clamp-2 text-[14.5px] font-semibold leading-snug text-[var(--text)] sm:truncate">
                {p.name}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {urgent ? (
                <Badge variant="error" label={p.deadlineBadge} />
              ) : (
                <span className="whitespace-nowrap text-[13px] tabular-nums text-[var(--text-subtle)]" title={p.deadlineText} aria-label={`마감 ${p.deadlineText}`}>
                  {p.deadlineBadge}
                </span>
              )}
              <span aria-hidden="true" className="hidden text-[var(--text-subtle)] sm:inline">
                →
              </span>
            </div>
          </div>
        );
        return (
          <li key={p.id}>
            {p.href ? (
              <Link href={p.href} className="block hover:text-[var(--accent-dark)]">
                {body}
              </Link>
            ) : (
              body
            )}
          </li>
        );
      })}
    </ul>
  );
}
