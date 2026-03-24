"use client";

import Link from "next/link";

const CATEGORY_COLORS: Record<string, string> = {
  출산: "#C0506A",
  육아: "#5A8A5A",
  청년: "#4A7A9A",
  주거: "#C49030",
  창업: "#7A4A80",
  기타복지: "#7A6050",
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
  const color = CATEGORY_COLORS[f.카테고리] || "#7A6050";
  const slug = f.슬러그;

  const isDateFormat = !!f.마감일 && /^\d{4}-\d{2}-\d{2}$/.test(f.마감일);
  const daysLeft = isDateFormat
    ? Math.ceil((new Date(f.마감일!).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : null;
  const isDeadlineSoon = daysLeft !== null && daysLeft <= 7 && daysLeft >= 0;
  const isAlwaysOpen = !f.마감일 || f.마감일 === "상시";

  const cardContent = (
    <article
      className="relative rounded-2xl overflow-hidden flex flex-col h-full cursor-pointer bg-white border border-[#F0EBE3] hover:border-[#E8DDD2] transition-all duration-200 group"
      style={{ boxShadow: "0 1px 3px rgba(0,0,0,0.04), 0 2px 6px rgba(0,0,0,0.03)" }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLElement).style.transform = "translateY(-2px)";
        (e.currentTarget as HTMLElement).style.boxShadow = "0 4px 12px rgba(0,0,0,0.07), 0 8px 24px rgba(0,0,0,0.06)";
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.transform = "translateY(0)";
        (e.currentTarget as HTMLElement).style.boxShadow = "0 1px 3px rgba(0,0,0,0.04), 0 2px 6px rgba(0,0,0,0.03)";
      }}
    >
      {/* 좌측 카테고리 컬러 바 */}
      <div
        className="absolute left-0 top-0 bottom-0 w-[3px]"
        style={{ backgroundColor: color }}
      />

      <div className="p-5 pl-5 flex flex-col flex-1">
        {/* 카테고리 배지 + 마감 */}
        <div className="flex items-center justify-between mb-3">
          <span
            className="text-[11px] font-semibold px-2.5 py-1 rounded-full"
            style={{
              backgroundColor: `${color}15`,
              color: color,
            }}
          >
            {f.카테고리}
          </span>
          {isDeadlineSoon && daysLeft !== null && (
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-600 border border-rose-100">
              D-{daysLeft}
            </span>
          )}
          {!isDeadlineSoon && !isAlwaysOpen && f.마감일 && (
            <span className="text-[11px] text-stone-400 truncate max-w-[100px]">
              {isDateFormat ? `~${f.마감일}` : f.마감일}
            </span>
          )}
          {isAlwaysOpen && (
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-100">
              상시
            </span>
          )}
        </div>

        {/* 사업명 */}
        <h3 className="font-semibold text-stone-800 text-sm mb-2 line-clamp-2 leading-snug group-hover:text-stone-900 transition-colors">
          {f.사업명}
        </h3>

        {/* 지원금액 */}
        {f.지원금액 && (
          <p className="text-sm font-bold mb-2" style={{ color }}>
            {f.지원금액}
          </p>
        )}

        {/* 지원대상 */}
        <p className="text-xs text-stone-500 line-clamp-2 flex-1 leading-relaxed">
          {f.지원대상}
        </p>

        {/* 지역 + 화살표 */}
        <div className="mt-4 pt-3 border-t border-[#F5F0E8] flex items-center justify-between">
          {(f.시도 || f.시군구) ? (
            <p className="text-[11px] text-stone-400 flex items-center gap-1">
              <span>📍</span>
              {[f.시도, f.시군구].filter(Boolean).join(" ")}
            </p>
          ) : <span />}
          <span
            className="text-xs font-semibold group-hover:translate-x-0.5 transition-transform"
            style={{ color }}
          >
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
