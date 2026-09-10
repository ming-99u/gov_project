"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { CATEGORY_COLORS } from "@/lib/constants";

interface Program {
  id: string;
  fields: {
    사업명: string;
    카테고리: string;
    지원대상?: string;
    지원금액?: string;
    마감일?: string;
    슬러그?: string;
  };
}

export default function NewPostsBanner() {
  const [programs, setPrograms] = useState<Program[]>([]);
  const [current, setCurrent] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    fetch("/api/programs?sort=latest&pageSize=6")
      .then((r) => r.json())
      .then((data) => setPrograms(data.records ?? []))
      .catch(() => {});
  }, []);

  const startInterval = useCallback(() => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    intervalRef.current = setInterval(() => {
      setCurrent((prev) => (prev + 1) % Math.max(programs.length, 1));
    }, 4000);
  }, [programs.length]);

  useEffect(() => {
    if (programs.length < 2) return;
    startInterval();
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [programs.length, startInterval]);

  const goTo = (idx: number) => {
    setCurrent(idx);
    startInterval();
  };

  if (programs.length === 0) return null;

  const p = programs[current];
  const color = CATEGORY_COLORS[p.fields.카테고리] || "#C49030";
  const slug = p.fields.슬러그;

  const isUrgent =
    p.fields.마감일 &&
    p.fields.마감일 !== "상시" &&
    (() => {
      const diff = (new Date(p.fields.마감일!).getTime() - Date.now()) / 86400000;
      return diff >= 0 && diff <= 7;
    })();

  return (
    <div
      className="relative overflow-hidden rounded-2xl border border-[var(--border)] shadow-sm bg-white"
      style={{ borderTop: `3px solid ${color}` }}
      onMouseEnter={() => { if (intervalRef.current) clearInterval(intervalRef.current); }}
      onMouseLeave={() => { if (programs.length >= 2) startInterval(); }}
    >
      {/* 신규 배지 */}
      <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5 bg-white/85 backdrop-blur-sm border border-[var(--accent-border)]/60 rounded-full px-2.5 py-1 shadow-sm">
        <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-soft)]0 animate-pulse" />
        <span className="text-[var(--accent-dark)] text-[10px] font-bold" style={{ letterSpacing: "-0.01em" }}>
          신규 등록
        </span>
      </div>

      {/* 슬라이드 트랙 */}
      <div
        className="flex transition-transform duration-500 ease-in-out"
        style={{ transform: `translateX(-${current * 100}%)` }}
      >
        {programs.map((prog) => {
          const c = CATEGORY_COLORS[prog.fields.카테고리] || "#C49030";
          const urgent =
            prog.fields.마감일 &&
            prog.fields.마감일 !== "상시" &&
            (() => {
              const diff = (new Date(prog.fields.마감일!).getTime() - Date.now()) / 86400000;
              return diff >= 0 && diff <= 7;
            })();

          return (
            <div
              key={prog.id}
              className="w-full flex-shrink-0 px-4 pt-10 pb-4"
              style={{ minWidth: "100%" }}
            >
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex-1 min-w-0">
                  {/* 카테고리 */}
                  <span
                    className="text-[11px] font-semibold px-2 py-0.5 rounded-full inline-block mb-1.5"
                    style={{ backgroundColor: `${c}15`, color: c, border: `1px solid ${c}30` }}
                  >
                    {prog.fields.카테고리}
                  </span>

                  {/* 제목 */}
                  <p
                    className="font-bold text-[var(--text)] leading-snug line-clamp-2 mb-1"
                    style={{ fontSize: "0.95rem", letterSpacing: "-0.025em" }}
                  >
                    {prog.fields.사업명}
                  </p>

                  {/* 지원금액 + 마감일 */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {prog.fields.지원금액 && (
                      <span className="text-xs font-semibold" style={{ color: c }}>
                        최대 {prog.fields.지원금액}
                      </span>
                    )}
                    {prog.fields.마감일 && (
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                          urgent
                            ? "bg-[var(--danger-soft)] text-[var(--danger)] border border-[var(--danger-border)]"
                            : prog.fields.마감일 === "상시"
                            ? "bg-[var(--accent-soft)] text-[var(--accent-dark)] border border-[var(--accent-border)]"
                            : "bg-[var(--surface-subtle)] text-[var(--text-muted)]"
                        }`}
                      >
                        {prog.fields.마감일 === "상시"
                          ? "상시 신청"
                          : urgent
                          ? `마감 임박 · ${prog.fields.마감일}`
                          : `~${prog.fields.마감일}`}
                      </span>
                    )}
                  </div>
                </div>

                {/* CTA */}
                {prog.fields.슬러그 && (
                  <Link
                    href={`/post/${prog.fields.슬러그}`}
                    className="flex-shrink-0 inline-flex items-center gap-1 text-xs font-semibold px-4 py-2 rounded-xl text-white transition-opacity hover:opacity-90 shadow-sm"
                    style={{ backgroundColor: c }}
                  >
                    자세히 보기
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* 도트 인디케이터 */}
      {programs.length > 1 && (
        <div className="flex justify-center gap-1.5 pb-3">
          {programs.map((_, idx) => (
            <button
              key={idx}
              onClick={() => goTo(idx)}
              className="rounded-full transition-all duration-300"
              style={{
                width: idx === current ? "16px" : "6px",
                height: "6px",
                backgroundColor: idx === current ? color : "var(--border-strong)",
              }}
              aria-label={`슬라이드 ${idx + 1}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
