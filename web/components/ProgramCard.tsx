"use client";

import Link from "next/link";
import { CATEGORY_COLORS, DATE_FORMAT_REGEX } from "@/lib/constants";

interface ProgramCardProps {
  data: {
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
}

export default function ProgramCard({ data }: ProgramCardProps) {
  const f = data.fields;
  const color = CATEGORY_COLORS[f.카테고리] || "#7A6050";
  const slug = f.슬러그;

  const isDateFormat = !!f.마감일 && DATE_FORMAT_REGEX.test(f.마감일);
  const daysLeft = isDateFormat
    ? Math.ceil((new Date(f.마감일!).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : null;
  const isDeadlineSoon = daysLeft !== null && daysLeft <= 7 && daysLeft >= 0;
  const isAlwaysOpen = !f.마감일 || f.마감일 === "상시";

  const cardContent = (
    <article
      className="relative rounded-2xl overflow-hidden flex flex-col h-full cursor-pointer bg-white border border-[#F0EBE3] group"
      style={{
        boxShadow: "var(--shadow-sm)",
        transition: "border-color 0.22s var(--ease-smooth), box-shadow 0.22s var(--ease-smooth), transform 0.22s var(--ease-smooth)",
      }}
      onMouseEnter={(e) => {
        const el = e.currentTarget as HTMLElement;
        el.style.transform = "translateY(-4px)";
        el.style.boxShadow = "var(--shadow-md)";
        el.style.borderColor = "#E0D5C8";
      }}
      onMouseLeave={(e) => {
        const el = e.currentTarget as HTMLElement;
        el.style.transform = "translateY(0)";
        el.style.boxShadow = "var(--shadow-sm)";
        el.style.borderColor = "#F0EBE3";
      }}
    >
      {/* ── 상단 컬러 스트라이프 ── */}
      <div
        className="h-[4px] w-full flex-shrink-0"
        style={{ background: `linear-gradient(90deg, ${color}, ${color}55)` }}
      />

      <div className="p-5 flex flex-col flex-1">
        {/* ── 카테고리 배지 + 마감 배지 ── */}
        <div className="flex items-center justify-between mb-3">
          <span
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full tracking-wide"
            style={{ backgroundColor: `${color}12`, color }}
          >
            <span
              className="w-1.5 h-1.5 rounded-full flex-shrink-0"
              style={{ backgroundColor: color }}
            />
            {f.카테고리}
          </span>

          {isDeadlineSoon && daysLeft !== null && (
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-600 border border-rose-100 tracking-wide">
              D-{daysLeft}
            </span>
          )}
          {!isDeadlineSoon && !isAlwaysOpen && f.마감일 && (
            <span className="text-[11px] text-stone-400 tabular-nums">
              {isDateFormat ? `~${f.마감일}` : f.마감일}
            </span>
          )}
          {isAlwaysOpen && (
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-100">
              상시
            </span>
          )}
        </div>

        {/* ── 사업명 ── */}
        <h3
          className="font-bold text-stone-800 text-[14px] mb-2 line-clamp-2 leading-snug"
          style={{ letterSpacing: "-0.025em" }}
        >
          {f.사업명}
        </h3>

        {/* ── 지원금액 ── */}
        {f.지원금액 && (
          <p
            className="text-sm font-bold mb-2"
            style={{ color, letterSpacing: "-0.01em" }}
          >
            {f.지원금액}
          </p>
        )}

        {/* ── 지원대상 ── */}
        <p className="text-xs text-stone-500 line-clamp-2 flex-1 leading-relaxed">
          {f.지원대상}
        </p>

        {/* ── 하단: 지역 + 보기 화살표 ── */}
        <div className="mt-4 pt-3 border-t border-[#F5F0E8] flex items-center justify-between">
          {(f.시도 || f.시군구) ? (
            <p className="text-[11px] text-stone-400 flex items-center gap-1">
              <svg className="w-3 h-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              {[f.시도, f.시군구].filter(Boolean).join(" ")}
            </p>
          ) : <span />}

          <span
            className="w-6 h-6 rounded-full flex items-center justify-center opacity-40 group-hover:opacity-100 transition-all duration-200"
            style={{ backgroundColor: `${color}15`, color }}
          >
            <svg className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform duration-200" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
            </svg>
          </span>
        </div>
      </div>
    </article>
  );

  if (slug) {
    return (
      <Link href={`/post/${slug}`} className="block h-full">
        {cardContent}
      </Link>
    );
  }

  return cardContent;
}
