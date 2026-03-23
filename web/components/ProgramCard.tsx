"use client";

import Link from "next/link";

const CATEGORY_COLORS: Record<string, string> = {
  출산: "#e91e8c",
  육아: "#10b981",
  청년: "#3b82f6",
  주거: "#f59e0b",
  창업: "#7c3aed",
  기타복지: "#64748b",
};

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
  const color = CATEGORY_COLORS[f.카테고리] || "#64748b";
  const slug = f.슬러그;

  const isDateFormat = !!f.마감일 && /^\d{4}-\d{2}-\d{2}$/.test(f.마감일);
  const daysLeft = isDateFormat
    ? Math.ceil((new Date(f.마감일!).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : null;
  const isDeadlineSoon = daysLeft !== null && daysLeft <= 7 && daysLeft >= 0;
  const isAlwaysOpen = !f.마감일 || f.마감일 === "상시";

  const cardContent = (
    <article
      className="relative rounded-2xl overflow-hidden flex flex-col h-full cursor-pointer transition-all duration-200 group bg-white border border-slate-100 hover:border-slate-200 hover:shadow-md"
      style={{ boxShadow: "0 1px 3px rgba(0,0,0,0.06)" }}
    >
      {/* 상단 컬러 라인 */}
      <div className="h-0.5 w-full" style={{ background: `linear-gradient(90deg, ${color}, ${color}44)` }} />

      <div className="p-5 flex flex-col flex-1">
        {/* 카테고리 배지 + 마감 */}
        <div className="flex items-center justify-between mb-3">
          <span
            className="text-xs font-semibold px-2.5 py-1 rounded-full"
            style={{
              backgroundColor: `${color}15`,
              color: color,
              border: `1px solid ${color}25`,
            }}
          >
            {f.카테고리}
          </span>
          {isDeadlineSoon && daysLeft !== null && (
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-red-50 text-red-500 border border-red-100">
              D-{daysLeft}
            </span>
          )}
          {!isDeadlineSoon && !isAlwaysOpen && f.마감일 && (
            <span className="text-xs text-slate-400 truncate max-w-[110px]">
              {isDateFormat ? `~${f.마감일}` : f.마감일}
            </span>
          )}
          {isAlwaysOpen && (
            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-600 border border-emerald-100">
              상시
            </span>
          )}
        </div>

        {/* 사업명 */}
        <h3 className="font-semibold text-slate-800 text-sm mb-2 line-clamp-2 leading-snug group-hover:text-slate-900 transition-colors">
          {f.사업명}
        </h3>

        {/* 지원금액 */}
        {f.지원금액 && (
          <p className="text-sm font-semibold mb-2" style={{ color }}>
            {f.지원금액}
          </p>
        )}

        {/* 지원대상 */}
        <p className="text-xs text-slate-500 line-clamp-2 flex-1 leading-relaxed">
          {f.지원대상}
        </p>

        {/* 지역 + 화살표 */}
        <div className="mt-4 flex items-center justify-between">
          {(f.시도 || f.시군구) ? (
            <p className="text-xs text-slate-400">
              📍 {[f.시도, f.시군구].filter(Boolean).join(" ")}
            </p>
          ) : <span />}
          <span className="text-xs font-medium transition-transform group-hover:translate-x-0.5" style={{ color }}>
            →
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
