"use client";

import { useState, useEffect } from "react";

export interface RegionItem {
  name: string;
  filter: string;
  x: number;
  y: number;
  group: keyof typeof GROUP_META;
}

export const GROUP_META = {
  수도권: { color: "#C06040", glow: "rgba(192,96,64,0.55)"  },
  강원:   { color: "#4A8855", glow: "rgba(74,136,85,0.55)"  },
  충청:   { color: "#C49828", glow: "rgba(196,152,40,0.55)" },
  전라:   { color: "#884A80", glow: "rgba(136,74,128,0.55)" },
  경상:   { color: "#B84040", glow: "rgba(184,64,64,0.55)"  },
  제주:   { color: "#3A8A90", glow: "rgba(58,138,144,0.55)" },
} as const;

export const REGIONS: RegionItem[] = [
  // 수도권
  { name: "서울",   filter: "서울",   x: 36, y: 20, group: "수도권" },
  { name: "인천",   filter: "인천",   x: 27, y: 24, group: "수도권" },
  { name: "경기",   filter: "경기",   x: 35, y: 31, group: "수도권" },
  // 강원
  { name: "강원",   filter: "강원",   x: 60, y: 17, group: "강원"   },
  // 충청
  { name: "충북",   filter: "충북",   x: 49, y: 39, group: "충청"   },
  { name: "충남",   filter: "충남",   x: 31, y: 45, group: "충청"   },
  { name: "세종",   filter: "세종",   x: 41, y: 47, group: "충청"   },
  { name: "대전",   filter: "대전",   x: 45, y: 53, group: "충청"   },
  // 경상
  { name: "경북",   filter: "경북",   x: 63, y: 38, group: "경상"   },
  { name: "대구",   filter: "대구",   x: 61, y: 51, group: "경상"   },
  { name: "울산",   filter: "울산",   x: 70, y: 57, group: "경상"   },
  { name: "부산",   filter: "부산",   x: 65, y: 65, group: "경상"   },
  { name: "경남",   filter: "경남",   x: 56, y: 64, group: "경상"   },
  // 전라
  { name: "전북",   filter: "전북",   x: 37, y: 58, group: "전라"   },
  { name: "광주",   filter: "광주",   x: 43, y: 68, group: "전라"   },
  { name: "전남",   filter: "전남",   x: 34, y: 74, group: "전라"   },
  // 제주
  { name: "제주도", filter: "제주도", x: 41, y: 87, group: "제주"   },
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

/* ─── 남한 윤곽 SVG 경로 (viewBox 0 0 100 112) ─── */
const KOREA_MAIN =
  "M 19 17 L 23 11 L 33 8 L 50 6 L 66 9 L 73 13 " +
  "L 77 22 L 79 36 L 79 50 L 76 61 L 72 68 " +
  "L 67 74 L 60 79 L 50 83 L 40 84 " +
  "L 30 80 L 22 74 L 15 63 L 13 48 " +
  "L 14 34 L 16 24 Z";

interface Props {
  selected: string;
  onSelect: (filter: string) => void;
  counts?: Record<string, number>;
  countsLoading?: boolean;
}

export default function RegionMap({
  selected,
  onSelect,
  counts = {},
  countsLoading = false,
}: Props) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setEntered(true), 80);
    return () => clearTimeout(t);
  }, []);

  return (
    <div
      className="relative w-full rounded-3xl overflow-hidden"
      style={{ paddingBottom: "112%" }}
    >
      {/* ══════════════════════════════════════
          MAP BACKGROUND — 바다 + 육지 SVG
         ══════════════════════════════════════ */}
      <svg
        className="absolute inset-0 w-full h-full"
        viewBox="0 0 100 112"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          {/* 바다 그라디언트 */}
          <linearGradient id="rm-ocean" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%"   stopColor="#CCDDE8" />
            <stop offset="55%"  stopColor="#BDD0DE" />
            <stop offset="100%" stopColor="#B0C4D4" />
          </linearGradient>

          {/* 육지 그라디언트 */}
          <linearGradient id="rm-land" x1="0" y1="0" x2="0.3" y2="1">
            <stop offset="0%"   stopColor="#F2E6CE" />
            <stop offset="100%" stopColor="#E6D4B4" />
          </linearGradient>

          {/* 육지 그림자 */}
          <filter id="rm-shadow" x="-10%" y="-10%" width="120%" height="130%">
            <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="rgba(80,52,20,0.22)" />
          </filter>

          {/* 바다 비네트 */}
          <radialGradient id="rm-vignette" cx="50%" cy="50%" r="65%">
            <stop offset="0%"   stopColor="transparent" />
            <stop offset="100%" stopColor="rgba(100,130,150,0.25)" />
          </radialGradient>

          {/* 버블 글로우 클립용 */}
          <clipPath id="rm-clip">
            <rect width="100" height="112" />
          </clipPath>
        </defs>

        {/* 바다 */}
        <rect width="100" height="112" fill="url(#rm-ocean)" />
        <rect width="100" height="112" fill="url(#rm-vignette)" />

        {/* 격자선 (위도/경도 느낌) */}
        {[15, 25, 35, 45, 55, 65, 75, 85, 95].map((y) => (
          <line
            key={`hy${y}`}
            x1="0" y1={y} x2="100" y2={y}
            stroke="rgba(140,170,190,0.14)" strokeWidth="0.4"
          />
        ))}
        {[15, 25, 35, 45, 55, 65, 75, 85].map((x) => (
          <line
            key={`vx${x}`}
            x1={x} y1="0" x2={x} y2="112"
            stroke="rgba(140,170,190,0.14)" strokeWidth="0.4"
          />
        ))}

        {/* ── 남한 본토 ── */}
        <path
          d={KOREA_MAIN}
          fill="url(#rm-land)"
          stroke="rgba(139,100,56,0.4)"
          strokeWidth="0.9"
          strokeLinejoin="round"
          filter="url(#rm-shadow)"
        />

        {/* ── 제주도 ── */}
        <ellipse
          cx="41" cy="94"
          rx="9.5" ry="3.8"
          fill="url(#rm-land)"
          stroke="rgba(139,100,56,0.4)"
          strokeWidth="0.75"
          filter="url(#rm-shadow)"
        />

        {/* 서해/남해 물결 힌트 (점선) */}
        {[
          "M 5 35 Q 9 30 5 25",
          "M 5 55 Q 9 50 5 45",
          "M 5 70 Q 9 65 5 60",
        ].map((d, i) => (
          <path
            key={i}
            d={d}
            fill="none"
            stroke="rgba(160,190,210,0.35)"
            strokeWidth="0.6"
            strokeDasharray="1.5 2"
          />
        ))}
      </svg>

      {/* ══════════════════════════════════════
          REGION BUBBLES
         ══════════════════════════════════════ */}
      {REGIONS.map((region, i) => {
        const meta    = GROUP_META[region.group];
        const isSel   = selected === region.filter;
        const isHov   = hovered === region.name;
        const isActive = isSel || isHov;
        const isDimmed = Boolean(hovered || selected) && !isActive;
        const count    = counts[region.filter] ?? 0;

        const scale = isSel ? 1.22 : isHov ? 1.12 : entered ? 1 : 0;
        const opacity = !entered ? 0 : isDimmed ? 0.22 : 1;
        const delay   = entered ? 0 : i * 32;

        return (
          <button
            key={region.name}
            onClick={() => onSelect(isSel ? "" : region.filter)}
            onMouseEnter={() => setHovered(region.name)}
            onMouseLeave={() => setHovered(null)}
            aria-label={`${region.name} ${count}건`}
            className="absolute"
            style={{
              left: `${region.x}%`,
              top:  `${region.y}%`,
              transform: `translate(-50%, -50%) scale(${scale})`,
              opacity,
              transition: `transform 0.3s cubic-bezier(0.34,1.56,0.64,1) ${delay}ms, opacity 0.3s ease ${delay}ms`,
              zIndex: isActive ? 30 : 5,
            }}
          >
            {/* 선택 링 */}
            {isSel && (
              <span
                className="absolute inset-0 rounded-full animate-ping"
                style={{
                  backgroundColor: `${meta.color}30`,
                  animationDuration: "1.8s",
                }}
              />
            )}

            <div
              className="relative flex flex-col items-center justify-center rounded-full"
              style={{
                width: 64,
                height: 64,
                background: isActive
                  ? `radial-gradient(circle at 38% 30%, ${meta.color}D8, ${meta.color})`
                  : "radial-gradient(circle at 38% 30%, rgba(255,255,255,0.98), rgba(248,242,232,0.92))",
                border: isActive
                  ? `2.5px solid rgba(255,255,255,0.45)`
                  : `2px solid rgba(255,255,255,0.96)`,
                boxShadow: isSel
                  ? `0 0 0 4px ${meta.glow}, 0 10px 36px ${meta.glow}, 0 2px 8px rgba(0,0,0,0.2), inset 0 1px 0 rgba(255,255,255,0.35)`
                  : isHov
                  ? `0 0 0 3px ${meta.glow}, 0 8px 24px rgba(0,0,0,0.18), inset 0 1px 0 rgba(255,255,255,0.5)`
                  : "0 4px 16px rgba(0,0,0,0.15), 0 1px 4px rgba(0,0,0,0.08), inset 0 1px 0 rgba(255,255,255,0.7)",
                backdropFilter: "blur(10px)",
                transition: "background 0.22s ease, box-shadow 0.22s ease, border 0.22s ease",
              }}
            >
              {/* 건수 */}
              {countsLoading ? (
                <div
                  className="w-7 h-3 rounded-full animate-pulse"
                  style={{
                    backgroundColor: isActive
                      ? "rgba(255,255,255,0.3)"
                      : `${meta.color}20`,
                  }}
                />
              ) : count > 0 ? (
                <span
                  className="text-[16px] font-black tabular-nums leading-none"
                  style={{
                    color: isActive ? "#fff" : meta.color,
                    letterSpacing: "-0.05em",
                    textShadow: isActive ? "0 1px 3px rgba(0,0,0,0.2)" : "none",
                  }}
                >
                  {count > 99 ? "99+" : count}
                </span>
              ) : (
                <span
                  className="text-[12px]"
                  style={{ color: isActive ? "rgba(255,255,255,0.4)" : "rgba(0,0,0,0.18)" }}
                >
                  —
                </span>
              )}

              {/* 지역명 */}
              <span
                className="text-[11px] font-bold leading-none mt-[3px] select-none"
                style={{
                  color: isActive ? "rgba(255,255,255,0.9)" : "rgba(55,35,15,0.68)",
                  letterSpacing: "-0.01em",
                }}
              >
                {region.name}
              </span>
            </div>
          </button>
        );
      })}

      {/* ══════════════════════════════════════
          범례
         ══════════════════════════════════════ */}
      <div
        className="absolute bottom-3 left-3 flex flex-col gap-1.5 rounded-2xl px-3 py-2.5"
        style={{
          background: "rgba(255,255,255,0.75)",
          backdropFilter: "blur(14px)",
          border: "1px solid rgba(255,255,255,0.95)",
          boxShadow: "0 2px 10px rgba(0,0,0,0.09)",
        }}
      >
        {(
          Object.entries(GROUP_META) as [
            keyof typeof GROUP_META,
            (typeof GROUP_META)[keyof typeof GROUP_META],
          ][]
        ).map(([name, meta]) => (
          <div key={name} className="flex items-center gap-1.5">
            <div
              className="w-2 h-2 rounded-full flex-shrink-0"
              style={{ backgroundColor: meta.color }}
            />
            <span
              className="text-[10px] font-semibold"
              style={{ color: "rgba(70,44,18,0.65)" }}
            >
              {name}
            </span>
          </div>
        ))}
      </div>

      {/* ── 힌트 ── */}
      <div
        className="absolute bottom-3 right-3 text-[10px] font-semibold px-2.5 py-1.5 rounded-full"
        style={{
          background: "rgba(255,255,255,0.75)",
          backdropFilter: "blur(14px)",
          border: "1px solid rgba(255,255,255,0.95)",
          color: "rgba(100,68,30,0.45)",
          boxShadow: "0 2px 8px rgba(0,0,0,0.07)",
        }}
      >
        탭하여 필터
      </div>
    </div>
  );
}
