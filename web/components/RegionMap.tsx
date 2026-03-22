"use client";

import { useState } from "react";

export interface RegionItem {
  name: string;   // 화면 표시명
  filter: string; // Airtable 시도 필드 값
  x: number;      // % from left
  y: number;      // % from top
  group: keyof typeof GROUP_META;
}

export const GROUP_META = {
  수도권: { color: "#6366f1", glow: "rgba(99,102,241,0.55)" },
  강원:   { color: "#10b981", glow: "rgba(16,185,129,0.55)" },
  충청:   { color: "#f59e0b", glow: "rgba(245,158,11,0.55)"  },
  전라:   { color: "#a855f7", glow: "rgba(168,85,247,0.55)"  },
  경상:   { color: "#ef4444", glow: "rgba(239,68,68,0.55)"   },
  제주:   { color: "#06b6d4", glow: "rgba(6,182,212,0.55)"   },
} as const;

export const REGIONS: RegionItem[] = [
  // 수도권
  { name: "서울",  filter: "서울",  x: 36, y: 20, group: "수도권" },
  { name: "인천",  filter: "인천",  x: 27, y: 24, group: "수도권" },
  { name: "경기",  filter: "경기",  x: 34, y: 31, group: "수도권" },
  // 강원
  { name: "강원",  filter: "강원",  x: 60, y: 17, group: "강원"   },
  // 충청
  { name: "충북",  filter: "충북",  x: 48, y: 39, group: "충청"   },
  { name: "충남",  filter: "충남",  x: 31, y: 44, group: "충청"   },
  { name: "세종",  filter: "세종",  x: 40, y: 46, group: "충청"   },
  { name: "대전",  filter: "대전",  x: 44, y: 52, group: "충청"   },
  // 경상
  { name: "경북",  filter: "경북",  x: 62, y: 38, group: "경상"   },
  { name: "대구",  filter: "대구",  x: 60, y: 51, group: "경상"   },
  { name: "울산",  filter: "울산",  x: 69, y: 57, group: "경상"   },
  { name: "부산",  filter: "부산",  x: 65, y: 64, group: "경상"   },
  { name: "경남",  filter: "경남",  x: 56, y: 63, group: "경상"   },
  // 전라
  { name: "전북",  filter: "전북",  x: 37, y: 58, group: "전라"   },
  { name: "광주",  filter: "광주",  x: 44, y: 68, group: "전라"   },
  { name: "전남",  filter: "전남",  x: 35, y: 73, group: "전라"   },
  // 제주
  { name: "제주도", filter: "제주도", x: 41, y: 84, group: "제주" },
];

interface Props {
  selected: string;
  onSelect: (filter: string) => void;
  counts?: Record<string, number>;
  countsLoading?: boolean;
}

export default function RegionMap({ selected, onSelect, counts = {}, countsLoading = false }: Props) {
  const [hovered, setHovered] = useState<string | null>(null);

  return (
    <div className="relative w-full" style={{ paddingBottom: "112%" }}>
      {/* 배경 */}
      <div className="absolute inset-0 rounded-3xl overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800" />
        {/* dot grid */}
        <div
          className="absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage: "radial-gradient(circle, #ffffff 1px, transparent 1px)",
            backgroundSize: "22px 22px",
          }}
        />
        {/* 상단 빛 번짐 */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-64 h-32 bg-blue-500/10 rounded-full blur-3xl" />
      </div>

      {/* 지역 버블 */}
      {REGIONS.map((region) => {
        const meta = GROUP_META[region.group];
        const isSelected = selected === region.filter;
        const isHovered = hovered === region.name;
        const active = isSelected || isHovered;
        const count = counts[region.filter] ?? 0;

        return (
          <button
            key={region.name}
            onClick={() => onSelect(isSelected ? "" : region.filter)}
            onMouseEnter={() => setHovered(region.name)}
            onMouseLeave={() => setHovered(null)}
            aria-label={`${region.name} 선택`}
            className="absolute"
            style={{
              left: `${region.x}%`,
              top: `${region.y}%`,
              transform: `translate(-50%, -50%) scale(${
                isSelected ? 1.22 : isHovered ? 1.1 : 1
              })`,
              transition: "transform 0.22s cubic-bezier(0.34,1.56,0.64,1)",
              zIndex: active ? 20 : 1,
            }}
          >
            <div
              className="relative flex items-center justify-center rounded-full"
              style={{
                width: 44,
                height: 44,
                backgroundColor: active
                  ? meta.color
                  : "rgba(255,255,255,0.07)",
                border: `2px solid ${
                  active ? meta.color : "rgba(255,255,255,0.16)"
                }`,
                boxShadow: isSelected
                  ? `0 0 0 3px ${meta.glow}, 0 0 18px ${meta.glow}, 0 0 36px ${meta.glow}`
                  : isHovered
                  ? `0 0 0 2px ${meta.glow}, 0 0 10px ${meta.glow}`
                  : "none",
                transition: "all 0.2s ease",
              }}
            >
              <span
                className="text-[11px] font-bold leading-none select-none"
                style={{
                  color: active ? "#fff" : "rgba(255,255,255,0.55)",
                  transition: "color 0.2s ease",
                }}
              >
                {region.name}
              </span>

              {/* 건수 뱃지 */}
              {countsLoading ? (
                <span
                  className="absolute -top-1.5 -right-1 w-4 h-4 rounded-full animate-pulse"
                  style={{
                    backgroundColor: meta.color,
                    opacity: 0.45,
                  }}
                />
              ) : count > 0 && (
                <span
                  className="absolute -top-1.5 -right-1 min-w-[16px] h-4 px-1 flex items-center justify-center rounded-full text-[9px] font-bold text-white"
                  style={{
                    backgroundColor: meta.color,
                    border: "1.5px solid rgba(0,0,0,0.35)",
                    opacity: active ? 1 : 0.65,
                  }}
                >
                  {count > 99 ? "99+" : count}
                </span>
              )}
            </div>
          </button>
        );
      })}

      {/* 범례 */}
      <div className="absolute bottom-3 left-3 space-y-[5px]">
        {Object.entries(GROUP_META).map(([group, meta]) => (
          <div key={group} className="flex items-center gap-1.5">
            <div
              className="w-2 h-2 rounded-full flex-shrink-0"
              style={{ backgroundColor: meta.color }}
            />
            <span
              className="text-[10px] font-medium"
              style={{ color: "rgba(255,255,255,0.38)" }}
            >
              {group}
            </span>
          </div>
        ))}
      </div>

      {/* 안내 문구 */}
      <div
        className="absolute bottom-3 right-3 text-[10px] font-medium"
        style={{ color: "rgba(255,255,255,0.25)" }}
      >
        tap to filter
      </div>
    </div>
  );
}
