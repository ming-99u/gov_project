"use client";

import Link from "next/link";
import CategoryIcon from "./CategoryIcon";
import { CATEGORY_COLORS, categoryLabel } from "@/lib/constants";
import type { MatchResult, Confidence } from "@/lib/eligibility";

export interface MatchItem {
  program: {
    id: string;
    fields: {
      사업명: string;
      카테고리: string;
      지원대상: string;
      지원금액: string;
      마감일?: string;
      슬러그?: string;
      공식URL?: string;
      시도?: string;
      시군구?: string;
    };
  };
  match: MatchResult;
  confidence: Confidence;
  basis: string | null;
}

const CONFIDENCE_NOTE: Record<Confidence, string> = {
  high: "공고문에서 자격 요건을 확인했습니다",
  medium: "일부 요건만 확인됐습니다",
  low: "요건을 자동으로 읽어내지 못했습니다",
};

export default function MatchCard({ item }: { item: MatchItem }) {
  const f = item.program.fields;
  const color = CATEGORY_COLORS[f.카테고리] || CATEGORY_COLORS["기타복지"];
  const { match } = item;
  const region = [f.시도, f.시군구].filter(Boolean).join(" ");

  const href = f.슬러그 ? `/post/${encodeURIComponent(f.슬러그)}` : f.공식URL;
  const external = !f.슬러그 && !!f.공식URL;

  const body = (
    <article className="card card-hover group flex h-full flex-col p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span
          className="inline-flex items-center gap-1.5 text-[13px] font-bold"
          style={{ color }}
        >
          <CategoryIcon name={f.카테고리} className="h-3.5 w-3.5" />
          {categoryLabel(f.카테고리)}
        </span>
        <span
          className={
            match.verdict === "likely"
              ? "badge badge-accent"
              : "badge badge-neutral"
          }
        >
          {match.verdict === "likely" ? "조건 충족" : "확인 필요"}
        </span>
      </div>

      <h3 className="mb-3 line-clamp-2 text-[15.5px] font-bold leading-[1.4] tracking-[-0.025em] text-[var(--text)]">
        {f.사업명}
      </h3>

      {f.지원금액 && (
        <div className="mb-3">
          <span className="block text-[13px] font-semibold uppercase tracking-[0.07em] text-[var(--text-subtle)]">
            지원금액
          </span>
          <span className="mt-0.5 line-clamp-3 text-[15px] font-extrabold leading-snug tracking-[-0.03em] text-[var(--text)]">
            {f.지원금액}
          </span>
        </div>
      )}

      {/* 왜 이 결과인지 — 근거를 숨기지 않는다 */}
      <div className="flex-1 space-y-1.5">
        {match.passed.slice(0, 3).map((p) => (
          <p key={p} className="flex items-start gap-1.5 text-[13px] text-[var(--text-muted)]">
            <svg className="mt-[3px] h-3 w-3 shrink-0 text-[var(--accent)]" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            {p}
          </p>
        ))}
        {item.confidence === "low" && match.unknown.length === 0 && match.passed.length === 0 && (
          <p className="flex items-start gap-1.5 text-[13px] text-[var(--text-subtle)]">
            <svg className="mt-[3px] h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path strokeLinecap="round" d="M12 8v5M12 16.5v.01" />
            </svg>
            자격 조건을 아직 읽어내지 못했어요 — 상세에서 확인하세요
          </p>
        )}
        {match.unknown.slice(0, 2).map((u) => (
          <p key={u} className="flex items-start gap-1.5 text-[13px] text-[var(--text-subtle)]">
            <svg className="mt-[3px] h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path strokeLinecap="round" d="M12 8v5M12 16.5v.01" />
            </svg>
            {u} 미입력
          </p>
        ))}
      </div>

      <div className="mt-4 space-y-2 border-t border-[var(--border)] pt-3">
        {item.basis && (
          <p className="line-clamp-1 text-[13px] text-[var(--text-subtle)]">
            근거: {item.basis}
          </p>
        )}
        <div className="flex items-center justify-between">
          <span className="text-[13px] text-[var(--text-subtle)]">
            {region || CONFIDENCE_NOTE[item.confidence]}
          </span>
          <span className="flex items-center gap-0.5 text-[13px] font-bold text-[var(--text-subtle)] transition-colors group-hover:text-[var(--accent-dark)]">
            {external ? "공고 보기" : "자세히"}
            <svg className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth={2.4} viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </span>
        </div>
      </div>
    </article>
  );

  if (!href) return body;

  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="block h-full rounded-[var(--r-lg)]" aria-label={`${f.사업명} 공고 보기 (새 창)`}>
      {body}
    </a>
  ) : (
    <Link href={href} className="block h-full rounded-[var(--r-lg)]" aria-label={`${f.사업명} 자세히 보기`}>
      {body}
    </Link>
  );
}
