"use client";

import Link from "next/link";
import CategoryIcon from "./CategoryIcon";
import BookmarkButton from "./BookmarkButton";
import { CATEGORY_COLORS, DATE_FORMAT_REGEX, categoryLabel } from "@/lib/constants";
import { plainText } from "@/lib/site";

interface ProgramCardProps {
  data: {
    id: string;
    fields: {
      사업명: string;
      카테고리: string;
      지원대상: string;
      지원금액: string;
      요약?: string;
      마감일?: string;
      슬러그?: string;
      공식URL?: string;
      시도?: string;
      시군구?: string;
    };
  };
}

export default function ProgramCard({ data }: ProgramCardProps) {
  const f = data.fields;
  const color = CATEGORY_COLORS[f.카테고리] || CATEGORY_COLORS["기타복지"];
  const slug = f.슬러그;

  const isDateFormat = !!f.마감일 && DATE_FORMAT_REGEX.test(f.마감일);
  const daysLeft = isDateFormat
    ? Math.ceil((new Date(f.마감일!).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : null;
  const isDeadlineSoon = daysLeft !== null && daysLeft <= 7 && daysLeft >= 0;
  const isAlwaysOpen = f.마감일 === "상시";
  const region = [f.시도, f.시군구].filter(Boolean).join(" ");
  const summary = f.요약 ? plainText(f.요약) : "";
  const target = plainText(f.지원대상);

  /** 마감 상태는 카드마다 정확히 하나만 — 우선순위대로 */
  const deadline = isDeadlineSoon ? (
    <span className="badge badge-danger">D-{daysLeft}</span>
  ) : isAlwaysOpen ? (
    <span className="text-[11px] font-semibold text-[var(--text-subtle)]">상시모집</span>
  ) : f.마감일 ? (
    <span className="text-[11px] tabular-nums text-[var(--text-subtle)]">
      {isDateFormat ? `~${f.마감일}` : f.마감일}
    </span>
  ) : <span className="text-[11px] text-[var(--text-subtle)]">일정 확인 필요</span>;

  const card = (
    <article className="card card-hover program-card group flex h-full flex-col p-5">
      {/* 카테고리 — 색은 아이콘과 글자에만, 배경은 쓰지 않는다 */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <span
          className="inline-flex items-center gap-1.5 text-[11.5px] font-bold tracking-tight"
          style={{ color }}
        >
          <CategoryIcon name={f.카테고리} className="h-3.5 w-3.5" />
          {categoryLabel(f.카테고리)}
        </span>
        {deadline}
      </div>

      {/* 사업명이 카드의 주인공 */}
      <h3 className="mb-3 line-clamp-2 text-[17px] font-bold leading-[1.4] tracking-[-0.025em] text-[var(--text)]">
        {f.사업명}
      </h3>

      {/* 한 줄 요약 — 2차 가공된 사업만 있다. 카드만 보고도 무슨 사업인지 알 수 있게 */}
      {summary && (
        <p className="mb-3 line-clamp-2 text-[14px] leading-[1.6] text-[var(--text-muted)]">{summary}</p>
      )}

      {/* 금액 — 사용자가 가장 먼저 찾는 값이라 라벨을 붙여 크게 */}
      {f.지원금액 && (
        <div className="program-amount mb-3">
          <span className="block text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[var(--text-subtle)]">
            지원 내용
          </span>
          <span className="mt-0.5 line-clamp-2 text-[15px] font-extrabold leading-snug tracking-[-0.03em] text-[var(--text)]">
            {plainText(f.지원금액)}
          </span>
        </div>
      )}

      {/* 대상 — 요약이 있으면 한 줄로 줄이고, 없으면 지금처럼 두 줄 */}
      {summary ? (
        target && (
          <p className="mt-auto line-clamp-1 text-[12.5px] leading-[1.5] text-[var(--text-subtle)]">
            <span className="font-semibold">대상</span> · {target}
          </p>
        )
      ) : (
        <div className="flex-1">
          <p className="line-clamp-2 text-[14px] leading-[1.6] text-[var(--text-muted)]">{target}</p>
        </div>
      )}

      <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3">
        {region ? (
          <span className="flex items-center gap-1 text-[11px] font-medium text-[var(--text-subtle)]">
            <svg className="h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a2 2 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            {region}
          </span>
        ) : (
          <span />
        )}

        <span className="flex items-center gap-2">
        <span className="flex items-center gap-0.5 text-[11.5px] font-bold text-[var(--text-subtle)] transition-colors group-hover:text-[var(--accent-dark)]">
          {slug || f.공식URL ? "자세히 보기" : "상세 정보 준비 중"}
          <svg className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth={2.4} viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        </span>
        <BookmarkButton programId={data.id} name={f.사업명} />
        </span>
      </div>
    </article>
  );

  if (slug) {
    return (
      <Link
        href={`/post/${encodeURIComponent(slug)}`}
        className="block h-full rounded-[var(--r-lg)]"
        aria-label={`${f.사업명} 자세히 보기`}
      >
        {card}
      </Link>
    );
  }

  if (f.공식URL) {
    return (
      <a
        href={f.공식URL}
        target="_blank"
        rel="noopener noreferrer"
        className="block h-full rounded-[var(--r-lg)]"
        aria-label={`${f.사업명} 공식 페이지로 이동 (새 창)`}
      >
        {card}
      </a>
    );
  }

  return card;
}
