"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import CategoryIcon from "./CategoryIcon";
import { CATEGORY_COLORS, DATE_FORMAT_REGEX, categoryLabel } from "@/lib/constants";

interface Program {
  id: string;
  fields: {
    사업명: string;
    카테고리: string;
    지원금액?: string;
    마감일?: string;
    슬러그?: string;
    공식URL?: string;
  };
}

/**
 * 히어로 우측 — 방금 올라온 공고
 *
 * 회전 배너 대신 3건을 한 번에 보여준다. 회전은 원하는 카드를 기다려야 하고
 * CTA 바로 옆에서 움직이면 시선을 뺏는다. 정지된 목록이 더 빨리 읽힌다.
 */
export default function LatestPanel() {
  const [items, setItems] = useState<Program[] | null>(null);

  useEffect(() => {
    fetch("/api/programs?sort=latest&pageSize=3")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setItems(d?.records ?? []))
      .catch(() => setItems([]));
  }, []);

  if (items !== null && items.length === 0) return null;

  return (
    <aside className="rounded-[var(--r-lg)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
      <div className="rule-label mb-3">방금 올라온 공고</div>

      <div className="space-y-1">
        {items === null
          ? Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="px-1 py-2.5">
                <div className="skeleton-shimmer mb-2 h-3.5 w-4/5" />
                <div className="skeleton-shimmer h-3 w-2/5" />
              </div>
            ))
          : items.map((p, i) => {
              const f = p.fields;
              const color = CATEGORY_COLORS[f.카테고리] || CATEGORY_COLORS["기타복지"];
              const href = f.슬러그
                ? `/post/${encodeURIComponent(f.슬러그)}`
                : f.공식URL;
              const isDate = !!f.마감일 && DATE_FORMAT_REGEX.test(f.마감일);
              const days = isDate
                ? Math.ceil((new Date(f.마감일!).getTime() - Date.now()) / 864e5)
                : null;
              const soon = days !== null && days >= 0 && days <= 7;

              const body = (
                <div
                  className={`group px-1 py-2.5 ${
                    i > 0 ? "border-t border-[var(--border)]" : ""
                  }`}
                >
                  <div className="mb-1 flex items-center gap-1.5">
                    <span
                      className="inline-flex items-center gap-1 text-[10.5px] font-bold"
                      style={{ color }}
                    >
                      <CategoryIcon name={f.카테고리} className="h-3 w-3" />
                      {categoryLabel(f.카테고리)}
                    </span>
                    {soon && (
                      <span className="badge badge-danger !px-1.5 !py-0 !text-[10px]">
                        D-{days}
                      </span>
                    )}
                  </div>
                  <p className="line-clamp-2 text-[12.5px] font-semibold leading-snug text-[var(--text)] transition-colors group-hover:text-[var(--accent-dark)]">
                    {f.사업명}
                  </p>
                  {f.지원금액 && (
                    <p className="mt-0.5 line-clamp-1 text-[11.5px] text-[var(--text-muted)]">
                      {f.지원금액}
                    </p>
                  )}
                </div>
              );

              return href ? (
                <Link key={p.id} href={href} className="block rounded-[var(--r-sm)]">
                  {body}
                </Link>
              ) : (
                <div key={p.id}>{body}</div>
              );
            })}
      </div>

      <Link
        href="/?all=1"
        className="mt-3 flex items-center justify-center gap-0.5 border-t border-[var(--border)] pt-3 text-[11.5px] font-bold text-[var(--text-subtle)] transition-colors hover:text-[var(--accent-dark)]"
      >
        전체 목록 보기
        <svg className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={2.4} viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
        </svg>
      </Link>
    </aside>
  );
}
