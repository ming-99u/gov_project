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

  // 마감일은 텍스트 필드: YYYY-MM-DD 형식일 때만 D-N 계산
  const isDateFormat = !!f.마감일 && /^\d{4}-\d{2}-\d{2}$/.test(f.마감일);
  const daysLeft = isDateFormat
    ? Math.ceil((new Date(f.마감일!).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : null;
  const isDeadlineSoon = daysLeft !== null && daysLeft <= 7 && daysLeft >= 0;
  const isAlwaysOpen = !f.마감일 || f.마감일 === "상시";

  const cardContent = (
    <article className="bg-white rounded-2xl shadow-sm border border-gray-100 hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 overflow-hidden flex flex-col h-full cursor-pointer">
      {/* 상단 색상 바 */}
      <div className="h-1.5" style={{ backgroundColor: color }} />

      <div className="p-5 flex flex-col flex-1">
        {/* 카테고리 배지 + 마감 */}
        <div className="flex items-center justify-between mb-3">
          <span
            className="text-xs font-semibold px-2.5 py-1 rounded-full text-white"
            style={{ backgroundColor: color }}
          >
            {f.카테고리}
          </span>
          {isDeadlineSoon && daysLeft !== null && (
            <span className="text-xs text-red-500 font-medium bg-red-50 px-2 py-0.5 rounded-full">
              D-{daysLeft}
            </span>
          )}
          {!isDeadlineSoon && !isAlwaysOpen && f.마감일 && (
            <span className="text-xs text-gray-400 truncate max-w-[110px]">
              {isDateFormat ? `~${f.마감일}` : f.마감일}
            </span>
          )}
          {isAlwaysOpen && (
            <span className="text-xs text-green-600 font-medium bg-green-50 px-2 py-0.5 rounded-full">
              상시
            </span>
          )}
        </div>

        {/* 사업명 */}
        <h3 className="font-bold text-gray-900 text-base mb-2 line-clamp-2 leading-snug">
          {f.사업명}
        </h3>

        {/* 지원금액 */}
        {f.지원금액 && (
          <p className="text-sm font-semibold mb-2" style={{ color }}>
            {f.지원금액}
          </p>
        )}

        {/* 지원대상 요약 */}
        <p className="text-sm text-gray-500 line-clamp-2 flex-1 leading-relaxed">
          {f.지원대상}
        </p>

        {/* 지역 정보 */}
        {(f.시도 || f.시군구) && (
          <p className="text-xs text-gray-400 mt-2">
            📍 {[f.시도, f.시군구].filter(Boolean).join(" ")}
          </p>
        )}

        {/* 하단 화살표 힌트 */}
        <div className="mt-4 flex items-center justify-end text-xs font-medium" style={{ color }}>
          자세히 보기 →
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
