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

export const SIGUNGU_MAP: Record<string, string[]> = {
  서울: ["강남구","강동구","강북구","강서구","관악구","광진구","구로구","금천구","노원구","도봉구","동대문구","동작구","마포구","서대문구","서초구","성동구","성북구","송파구","양천구","영등포구","용산구","은평구","종로구","중구","중랑구"],
  인천: ["강화군","계양구","남동구","동구","미추홀구","부평구","서구","연수구","옹진군","중구"],
  경기: ["가평군","고양시","과천시","광명시","광주시","구리시","군포시","김포시","남양주시","동두천시","부천시","성남시","수원시","시흥시","안산시","안성시","안양시","양주시","양평군","여주시","연천군","오산시","용인시","의왕시","의정부시","이천시","파주시","평택시","포천시","하남시","화성시"],
  강원: ["강릉시","고성군","동해시","삼척시","속초시","양구군","양양군","영월군","원주시","인제군","정선군","철원군","춘천시","태백시","평창군","홍천군","화천군","횡성군"],
  충북: ["괴산군","단양군","보은군","영동군","옥천군","음성군","제천시","증평군","진천군","청주시","충주시"],
  충남: ["계룡시","공주시","금산군","논산시","당진시","보령시","부여군","서산시","서천군","아산시","예산군","천안시","청양군","태안군","홍성군"],
  세종: ["세종시"],
  대전: ["대덕구","동구","서구","유성구","중구"],
  경북: ["경산시","경주시","고령군","구미시","김천시","문경시","봉화군","상주시","성주군","안동시","영덕군","영양군","영주시","영천시","예천군","울릉군","울진군","의성군","청도군","청송군","칠곡군","포항시"],
  대구: ["달서구","달성군","동구","북구","서구","수성구","중구"],
  울산: ["남구","동구","북구","울주군","중구"],
  부산: ["강서구","금정구","기장군","남구","동구","동래구","부산진구","북구","사상구","사하구","서구","수영구","연제구","영도구","중구","해운대구"],
  경남: ["거제시","거창군","고성군","김해시","남해군","밀양시","사천시","산청군","양산시","의령군","진주시","창녕군","창원시","통영시","하동군","함안군","함양군","합천군"],
  전북: ["고창군","군산시","김제시","남원시","무주군","부안군","순창군","완주군","익산시","임실군","장수군","전주시","정읍시","진안군"],
  광주: ["광산구","남구","동구","북구","서구"],
  전남: ["강진군","고흥군","곡성군","광양시","구례군","나주시","담양군","목포시","무안군","보성군","순천시","신안군","여수시","영광군","영암군","완도군","장성군","장흥군","진도군","함평군","해남군","화순군"],
  제주도: ["서귀포시","제주시"],
};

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
