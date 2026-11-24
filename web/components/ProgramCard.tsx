"use client";

import Link from "next/link";
import CategoryIcon from "./CategoryIcon";
import BookmarkButton from "./BookmarkButton";
import { CATEGORY_COLORS, categoryLabel } from "@/lib/constants";
import { deadlineDisplay } from "@/lib/deadline";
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
    /** 공개된 회원 후기·꿀팁 수 — 0·없음이면 배지를 그리지 않는다 */
    reviewCount?: number;
  };
}

export default function ProgramCard({ data }: ProgramCardProps) {
  const f = data.fields;
  const color = CATEGORY_COLORS[f.카테고리] || CATEGORY_COLORS["기타복지"];
  const slug = f.슬러그;

  const dl = deadlineDisplay(f.마감일);
  const region = [f.시도, f.시군구].filter(Boolean).join(" ");
  const summary = f.요약 ? plainText(f.요약) : "";
  const target = plainText(f.지원대상);
  const reviewCount = typeof data.reviewCount === "number" && data.reviewCount > 0 ? data.reviewCount : 0;

  /** 마감 상태는 카드마다 정확히 하나만 — 우선순위대로 */
  const deadline = !f.마감일 ? (
    <span className="text-[13px] text-[var(--text-subtle)]">일정 확인 필요</span>
  ) : dl.days !== null && dl.days >= 0 && dl.days <= 7 ? (
    <span className="badge badge-danger">{dl.dday}</span>
  ) : dl.days === null && dl.dday === "상시" && dl.text === "상시 신청 가능" ? (
    <span className="text-[13px] font-semibold text-[var(--text-subtle)]">상시모집</span>
  ) : (
    <span className="text-[13px] tabular-nums text-[var(--text-subtle)]">{dl.closed ? "마감" : dl.text.includes(" ~ ") ? `${dl.text.split(" ~ ").pop()}까지` : dl.text}</span>
  );

  const card = (
    <article className={`card card-hover program-card group flex h-full flex-col p-5${summary ? " has-summary" : ""}`}>
      {/* 카테고리 — 색은 아이콘과 글자에만, 배경은 쓰지 않는다 */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <span
          className="inline-flex items-center gap-1.5 text-[13px] font-bold tracking-tight"
          style={{ color }}
        >
          <CategoryIcon name={f.카테고리} className="h-3.5 w-3.5" />
          {categoryLabel(f.카테고리)}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {/* 후기가 쌓인 사업만 — "실제로 신청해 본 사람이 있다" 는 신호가 상세로 들어갈 이유가 된다 */}
          {reviewCount > 0 && (
            <span className="badge badge-accent" title={`회원 후기·꿀팁 ${reviewCount}건`}>
              💬 후기 {reviewCount}
            </span>
          )}
          {deadline}
        </span>
      </div>

      {/* 사업명이 카드의 주인공 */}
      <h3 className="mb-3 line-clamp-2 text-[17px] font-bold leading-[1.4] tracking-[-0.025em] text-[var(--text)]">
        {f.사업명}
      </h3>

      {/* 한 줄 요약 — 2차 가공된 사업만 있다. 카드만 보고도 무슨 사업인지 알 수 있게 */}
      {summary && (
        <p className="mb-3 line-clamp-2 text-[15px] leading-[1.6] text-[var(--text-muted)]">{summary}</p>
      )}

      {/* 금액 — 사용자가 가장 먼저 찾는 값이라 라벨을 붙여 크게 */}
      {f.지원금액 && (
        <div className="program-amount mb-3">
          <span className="block text-[13px] font-semibold text-[var(--text-subtle)]">
            지원 내용
          </span>
          <span className="mt-0.5 line-clamp-2 text-[15px] font-extrabold leading-snug tracking-[-0.03em] text-[var(--text)]">
            {plainText(f.지원금액)}
          </span>
        </div>
      )}

      {/* 대상 — 요약(2차 가공)이 있으면 카드에서는 뺀다. 카드에서 다 읽으면 상세로 들어갈 이유가 없고 휴대폰 카드가 300px 를 넘는다 */}
      {!summary && target && (
        <div className="flex-1">
          <p className="line-clamp-2 text-[15px] leading-[1.6] text-[var(--text-muted)]">{target}</p>
        </div>
      )}

      <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3">
        {region ? (
          <span className="flex items-center gap-1 text-[13px] font-medium text-[var(--text-subtle)]">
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
        <span className="flex items-center gap-0.5 text-[13px] font-bold text-[var(--text-subtle)] transition-colors group-hover:text-[var(--accent-dark)]">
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
