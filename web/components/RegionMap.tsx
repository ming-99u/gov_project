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
  수도권: { color: "#b06040", glow: "rgba(176,96,64,0.45)" },
  강원:   { color: "#5a8a5a", glow: "rgba(90,138,90,0.45)" },
  충청:   { color: "#c49030", glow: "rgba(196,144,48,0.45)" },
  전라:   { color: "#8a5a80", glow: "rgba(138,90,128,0.45)" },
  경상:   { color: "#b04848", glow: "rgba(176,72,72,0.45)"  },
  제주:   { color: "#4a8a8a", glow: "rgba(74,138,138,0.45)" },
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
        <div className="absolute inset-0 bg-gradient-to-br from-[#e8d5c0] via-[#dfc5a8] to-[#d4b490]" />
        {/* dot grid */}
        <div
          className="absolute inset-0 opacity-[0.12]"
          style={{
            backgroundImage: "radial-gradient(circle, #7c5c4e 1px, transparent 1px)",
            backgroundSize: "24px 24px",
          }}
        />
        {/* 상단 빛 번짐 */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-72 h-36 bg-amber-300/20 rounded-full blur-3xl" />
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
                isSelected ? 1.2 : isHovered ? 1.08 : 1
              })`,
              transition: "transform 0.22s cubic-bezier(0.34,1.56,0.64,1)",
              zIndex: active ? 20 : 1,
            }}
          >
            <div
              className="relative flex items-center justify-center rounded-full"
              style={{
                width: 52,
                height: 52,
                backgroundColor: active
                  ? meta.color
                  : "rgba(255,255,255,0.62)",
                border: `2px solid ${
                  active ? meta.color : "rgba(124,92,78,0.22)"
                }`,
                boxShadow: isSelected
                  ? `0 0 0 4px ${meta.glow}, 0 0 20px ${meta.glow}, 0 0 40px ${meta.glow}`
                  : isHovered
                  ? `0 0 0 3px ${meta.glow}, 0 0 12px ${meta.glow}`
                  : "0 2px 6px rgba(124,92,78,0.12)",
                transition: "all 0.2s ease",
              }}
            >
              <span
                className="text-[12px] font-bold leading-none select-none"
                style={{
                  color: active ? "#fff" : "rgba(72,44,18,0.82)",
                  transition: "color 0.2s ease",
                }}
              >
                {region.name}
              </span>

              {/* 건수 뱃지 */}
              {countsLoading ? (
                <span
                  className="absolute -top-1.5 -right-1 w-4 h-4 rounded-full animate-pulse"
                  style={{ backgroundColor: meta.color, opacity: 0.45 }}
                />
              ) : count > 0 && (
                <span
                  className="absolute -top-1.5 -right-1 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full text-[9px] font-bold text-white"
                  style={{
                    backgroundColor: meta.color,
                    border: "1.5px solid rgba(255,255,255,0.7)",
                    opacity: active ? 1 : 0.7,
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
      <div className="absolute bottom-3 left-3 flex flex-col gap-1">
        {(Object.entries(GROUP_META) as [keyof typeof GROUP_META, typeof GROUP_META[keyof typeof GROUP_META]][]).map(([name, meta]) => (
          <div key={name} className="flex items-center gap-1">
            <div className="w-2 h-2 rounded-full" style={{ backgroundColor: meta.color, opacity: 0.7 }} />
            <span className="text-[9px] font-medium" style={{ color: "rgba(100,68,40,0.55)" }}>{name}</span>
          </div>
        ))}
      </div>

      {/* 안내 문구 */}
      <div
        className="absolute bottom-3 right-3 text-[10px] font-medium"
        style={{ color: "rgba(124,92,78,0.4)" }}
      >
        탭하여 필터
      </div>
    </div>
  );
}
