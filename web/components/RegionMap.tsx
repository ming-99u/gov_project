"use client";

import { useState, useEffect } from "react";

export interface RegionItem {
  name: string;
  filter: string;
  /** % of container width  */
  x: number;
  /** % of container height */
  y: number;
  group: keyof typeof GROUP_META;
}

export const GROUP_META = {
  수도권: { color: "#C05A38", glow: "rgba(192,90,56,0.5)"   },
  강원:   { color: "#3D7A4A", glow: "rgba(61,122,74,0.5)"   },
  충청:   { color: "#B8900A", glow: "rgba(184,144,10,0.5)"  },
  전라:   { color: "#7A3E78", glow: "rgba(122,62,120,0.5)"  },
  경상:   { color: "#A83030", glow: "rgba(168,48,48,0.5)"   },
  제주:   { color: "#1E7F86", glow: "rgba(30,127,134,0.5)"  },
} as const;

/*
 * 버블 좌표 기준: SVG viewBox "-20 0 170 204"
 *   left% = (x_svg + 20) / 170 × 100
 *   top%  = y_svg        / 204 × 100
 * (padingBottom = 120% → 컨테이너 height = 1.2 × width)
 */
export const REGIONS: RegionItem[] = [
  // 수도권
  { name: "서울",   filter: "서울",   x: 44, y: 25, group: "수도권" },
  { name: "인천",   filter: "인천",   x: 31, y: 27, group: "수도권" },
  { name: "경기",   filter: "경기",   x: 51, y: 35, group: "수도권" },
  // 강원
  { name: "강원",   filter: "강원",   x: 68, y: 22, group: "강원"   },
  // 충청
  { name: "충북",   filter: "충북",   x: 58, y: 42, group: "충청"   },
  { name: "충남",   filter: "충남",   x: 34, y: 50, group: "충청"   },
  { name: "세종",   filter: "세종",   x: 43, y: 47, group: "충청"   },
  { name: "대전",   filter: "대전",   x: 50, y: 54, group: "충청"   },
  // 경상
  { name: "경북",   filter: "경북",   x: 68, y: 43, group: "경상"   },
  { name: "대구",   filter: "대구",   x: 64, y: 53, group: "경상"   },
  { name: "울산",   filter: "울산",   x: 75, y: 58, group: "경상"   },
  { name: "부산",   filter: "부산",   x: 69, y: 65, group: "경상"   },
  { name: "경남",   filter: "경남",   x: 57, y: 64, group: "경상"   },
  // 전라
  { name: "전북",   filter: "전북",   x: 40, y: 58, group: "전라"   },
  { name: "광주",   filter: "광주",   x: 37, y: 67, group: "전라"   },
  { name: "전남",   filter: "전남",   x: 29, y: 74, group: "전라"   },
  // 제주
  { name: "제주도", filter: "제주도", x: 26, y: 92, group: "제주"   },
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

/* ───────────────────────────────────────────
   실제 남한 윤곽 SVG 경로
   출처: southkorea/southkorea-maps (MIT)
   원본 viewBox: 0 0 130 204
   렌더 viewBox: -20 0 170 204 (좌우 패딩 +20)
   ─────────────────────────────────────────── */
const KOREA_MAIN =
  "M31.1,51c0.3-3.5-1.3-5.5-3.8-5.6c-2.5-0.2-2.2,5.2-6.6,0c-4.4-5.2-0.8-4.9-1.5-6.2" +
  "c-0.7-1.3-3.7-0.7-4.6-1.3c-0.8-0.7-2-1.5-0.7-3c1.4-1.5,1.7-2.5,3-3.9c1.4-1.3,2.4,0.6,4-0.7" +
  "c0.6-0.5,1-3,2.7-2.2s2.6,2.4,3.2,3.2c0,0,0.7,1.4,3,0.9l0,0l0.2-0.1c4.2-2,4.5-3.7,2.9-5.5" +
  "c-1.6-1.8-1.1,0,2.9-2.7c4-2.7,1.6-3.5-1.2-4.8s-0.7-2.1,0-2.2c0.9-0.2,3.3-1.8,3.9-2.2" +
  "s9-2.5,9-2.5l0.2-0.1c2.4-1.3,3.8-2.8,4.7-1.6c0.8,1.2,2.7,2.4,4.7,0.5c2-1.9,5.1-1.8,5.2-0.8" +
  "c0.2,1,0.8,2.2,3.5,2c2.7-0.2,11.3,0.4,11.3-2.7c0-3.1,4.7-3.2,5.6-2.4c0.8,0.8,1.3,4.5,2-0.4" +
  "c0.7-5,2.7-8.2,5.1-2.4c2.4,5.7,1.7,6.2,2.9,7.4c1.2,1.2,1.9,3.2,1.9,5.2c0,2,4.6,6.1,6.2,8.6" +
  "c1.7,2.5,6.4,7.1,7.8,8.8c1,1.2,2.2,7.4,4.2,10.3c2,2.9,4.3,3.4,5.9,9.1c0.7,2.6,0.8,2.8,0.8,2.8" +
  "l0.1,0.1c0,0,1.3,2.9,2.6,4c1.3,1.1,0.1,6.2,0,6.9c-0.1,0.7-1,1.6,0.2,2.7c1.5,1.4,0.3,6.2,0,8.9" +
  "c-0.3,2.7,1.7,6.8,0.7,8.6c-1,1.9-2.3-0.5-2,4c0.3,4.6,0.8,6.3,1.2,7.6c0.3,1.3-0.2,2.7,0.3,3.7" +
  "c0.5,1,3.2-0.5,3.4-1.7c0.2-1.2,2.5-1.3,2.2,1c-0.3,2.4,1.2,3.4,0,5.7c-1.2,2.4-0.9,3.5-1.9,5.4" +
  "c-1,1.9-1.9,1.4-0.8,3.2c0,0,0.3,0.8,0.2,1.4c-0.2,3-0.4,6.9-1.8,8.2c-2,1.8-2.3,2.1-2,2.8" +
  "c0.7,1.4-1.5,4.2-1.5,4.2l-0.3,0.8c-1.1,2.7-1.9,4.1-1.9,4.1c-1.6,4.1-3.7,3.6-4,3.1" +
  "c-0.4-0.5-3-0.7-3,0.6c0,1.3-1.6,2.2-1.6,2.2c-5.4,1.5-6.6,3.1-6.6,3.1l-0.2,0.2c-0.6,0.6-0.6,3.4-0.6,3.4" +
  "c-0.2,5.2-3.4,9.3-5.9,9.2s-7.2-0.1-7.8-3.7s-2.5-1.9-3.2-1.3c-0.8,0.6-3.9,1.2-4.8,1" +
  "c-0.9-0.1-1.9,0.6-2.1,2.5c0,0,0.7,1.9-1.7,0.8c-2.4-1.1-4.1-1-5.8-0.6v0l-0.2,1" +
  "c-0.7,1.4-0.7,5.2-7.6,3c-6.9-2.2-2.5,2-2.7,4.6c-0.2,2.5-1.3,3.7-4.9,2.4c-3.5-1.3-2,2-3.7,2" +
  "c-1.7,0-4.6-0.3-5.1,0.5c-0.5,0.8,0.2,3.4-1.3,4.2c-1.5,0.8-2.5,0.7-6.1,0.5c-3.5-0.2-8.9-0.2-8.9-0.2" +
  "l-5.4-2c0,0-3.4-1.7-4.4-1.5c-1,0.2-4.9,1.3-6.1,1.3c-1.2,0,5.4,6.3-3.7,5.6" +
  "c-4.9,4.6-6.5,1.8-6.8,0c-0.2-0.8-3.3,1-1.9-2.5c1.4-3.5,3.4-7.9,5.7-9.1" +
  "c0.8-0.4,3.7-1.9-0.5-3.2c-4.2-1.3-1.7-2-1.7-3.9c0-1.9-0.8-1.5-1.5-3c-0.7-1.5-0.2-2.4,0.7-3.2" +
  "c0.9-0.8,2.9,0.3,2.4-4.4c-0.2-1.4,0.5-1.1,2.2-1.5c2.8-0.7,3.4-2.7,0.7-4.2c-2.7-1.5-4.2-4-0.7-4.4" +
  "c3.5-0.3,5.1,0.5,7.1,0c2-0.5,4.6-1,3-4.2c-1.5-3.2,1.9-4.2,2-5.2s-0.9-0.8,0-2.5" +
  "c0.2-0.3,0.7-0.6,0.7-0.6s0.2-2.2,0.8-2.8c0.7-0.6,1.4-0.4,0.9-2.5c-0.5-2.2,2.6-4,2.8-4.1" +
  "c0.1-0.1,5.3-3.8,1.5-8.8c0,0-4.4-3.8-1.3-4.2l3.5-0.8l0,0L27,101c-3.9-3.6-2.4-4.1-1.2-4.9" +
  "c1.2-0.8,1-5.4-2.7-5.7c-3.7-0.3-5.9-4.2-4.6-7.3c1.4-3-0.7-5.7-3.2-4.1c-2.5,1.7-2.5-1.7-2.2-4" +
  "c0.3-2.4-0.2-4.9,1-6.1c0.7-0.7,7.3-6.1,7.9-6.4c0.7-0.3,1.9-1.3,5.2,0c3.4,1.3,4.1,1.6,4.4,1.7" +
  "c0,0,1,0.3,1.9,0.1c0.3-0.1,0-0.5,0-0.5c-0.1-0.4-3.5-4.1-4.6-5.8c-1.2-1.7-0.5-3.1,0.9-3.6" +
  "C31.2,53.9,31.1,51,31.1,51z";

const JEJU_MAIN =
  "M21.5,188.9c0,0-2.2,3.3-6.1,3.9c-3.9,0.6-2.5,5.8-0.3,7.2c2.2,1.4,3,3.7,6.1,1.6" +
  "c1.6-1.1,4.8,0.1,8.8-0.3c1.6-0.1,11.5-4.8,10.8-8.9c-0.8-4.1-2.7-6.6-7-5.3" +
  "c-4.3,1.3-7.5,1.1-8.7,1.1C23.8,188.4,22.8,188.1,21.5,188.9z";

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
    const t = setTimeout(() => setEntered(true), 60);
    return () => clearTimeout(t);
  }, []);

  return (
    /* paddingBottom 120% → height = 1.2 × width (viewBox 170:204 비율) */
    <div className="relative w-full" style={{ paddingBottom: "120%" }}>

      {/* ══ SVG 배경: 바다 + 육지 ══ */}
      <svg
        className="absolute inset-0 w-full h-full"
        viewBox="-20 0 170 204"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          {/* 바다 */}
          <linearGradient id="rm-ocean" x1="0" y1="0" x2="0.5" y2="1">
            <stop offset="0%"   stopColor="#C8DDE9" />
            <stop offset="55%"  stopColor="#B2CEDF" />
            <stop offset="100%" stopColor="#9ABDD0" />
          </linearGradient>

          {/* 육지 */}
          <linearGradient id="rm-land" x1="0.3" y1="0" x2="0.7" y2="1">
            <stop offset="0%"   stopColor="#F5EDD8" />
            <stop offset="55%"  stopColor="#EDE0C4" />
            <stop offset="100%" stopColor="#E0CFA8" />
          </linearGradient>

          {/* 제주도 */}
          <linearGradient id="rm-jeju" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%"   stopColor="#F0E5CC" />
            <stop offset="100%" stopColor="#E2D0AA" />
          </linearGradient>

          {/* 육지 그림자 */}
          <filter id="rm-shadow" x="-8%" y="-8%" width="116%" height="130%">
            <feDropShadow dx="0" dy="1.5" stdDeviation="2.5"
              floodColor="rgba(60,38,10,0.28)" />
          </filter>

          {/* 바다 비네트 */}
          <radialGradient id="rm-vignette" cx="50%" cy="50%" r="70%">
            <stop offset="0%"   stopColor="transparent" />
            <stop offset="100%" stopColor="rgba(40,70,90,0.18)" />
          </radialGradient>

          {/* 육지 내부 하이라이트 */}
          <radialGradient id="rm-highlight" cx="40%" cy="15%" r="55%">
            <stop offset="0%"   stopColor="rgba(255,250,238,0.55)" />
            <stop offset="100%" stopColor="transparent" />
          </radialGradient>
        </defs>

        {/* 바다 */}
        <rect x="-20" y="0" width="170" height="204" fill="url(#rm-ocean)" />
        <rect x="-20" y="0" width="170" height="204" fill="url(#rm-vignette)" />

        {/* 남한 본토 */}
        <path d={KOREA_MAIN} fill="url(#rm-land)"
          stroke="rgba(110,80,35,0.3)" strokeWidth="0.45"
          strokeLinejoin="round" filter="url(#rm-shadow)" />
        <path d={KOREA_MAIN} fill="url(#rm-highlight)" stroke="none" />

        {/* 제주도 */}
        <path d={JEJU_MAIN} fill="url(#rm-jeju)"
          stroke="rgba(110,80,35,0.3)" strokeWidth="0.45"
          strokeLinejoin="round" filter="url(#rm-shadow)" />

        {/* 서해 물결 */}
        {[
          "M -14 55 Q -10 51 -14 47",
          "M -14 80 Q -10 76 -14 72",
          "M -14 105 Q -10 101 -14 97",
        ].map((d, i) => (
          <path key={i} d={d} fill="none"
            stroke="rgba(140,180,205,0.45)" strokeWidth="0.6"
            strokeDasharray="1.4 2" />
        ))}

        {/* 동해 물결 */}
        {[
          "M 144 45 Q 140 41 144 37",
          "M 144 70 Q 140 66 144 62",
        ].map((d, i) => (
          <path key={i} d={d} fill="none"
            stroke="rgba(140,180,205,0.45)" strokeWidth="0.6"
            strokeDasharray="1.4 2" />
        ))}
      </svg>

      {/* ══ 지역 버블 ══ */}
      {REGIONS.map((region, i) => {
        const meta     = GROUP_META[region.group];
        const isSel    = selected === region.filter;
        const isHov    = hovered === region.name;
        const isActive = isSel || isHov;
        const isDimmed = Boolean(hovered || selected) && !isActive;
        const count    = counts[region.filter] ?? 0;

        const scale   = isSel ? 1.18 : isHov ? 1.08 : entered ? 1 : 0;
        const opacity = !entered ? 0 : isDimmed ? 0.16 : 1;
        const delay   = entered ? 0 : i * 26;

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
              transition: `transform 0.3s cubic-bezier(0.34,1.56,0.64,1) ${delay}ms,`
                        + `opacity 0.28s ease ${delay}ms`,
              zIndex: isActive ? 30 : 5,
            }}
          >
            {/* 선택 링 */}
            {isSel && (
              <span className="absolute inset-0 rounded-full animate-ping"
                style={{ backgroundColor: `${meta.color}22`, animationDuration: "2s" }} />
            )}

            {/* 버블 */}
            <div
              className="relative flex flex-col items-center justify-center rounded-full select-none"
              style={{
                width: 58,
                height: 58,
                background: isActive
                  ? `radial-gradient(circle at 34% 26%, ${meta.color}D8, ${meta.color}FF)`
                  : "radial-gradient(circle at 34% 26%, rgba(255,255,255,0.97) 0%, rgba(250,243,232,0.93) 100%)",
                border: isActive
                  ? "2px solid rgba(255,255,255,0.48)"
                  : "1.5px solid rgba(255,255,255,0.92)",
                boxShadow: isSel
                  ? `0 0 0 3px ${meta.color}38, 0 8px 24px ${meta.glow}, 0 2px 6px rgba(0,0,0,0.18), inset 0 1px 0 rgba(255,255,255,0.28)`
                  : isHov
                  ? `0 0 0 2px ${meta.color}28, 0 5px 16px rgba(0,0,0,0.15), inset 0 1px 0 rgba(255,255,255,0.5)`
                  : "0 3px 10px rgba(0,0,0,0.13), 0 1px 3px rgba(0,0,0,0.07), inset 0 1px 0 rgba(255,255,255,0.75)",
                backdropFilter: "blur(6px)",
                transition: "background 0.18s ease, box-shadow 0.18s ease",
              }}
            >
              {/* 건수 */}
              {countsLoading ? (
                <div className="w-6 h-2.5 rounded-full animate-pulse"
                  style={{ backgroundColor: isActive ? "rgba(255,255,255,0.3)" : `${meta.color}20` }} />
              ) : count > 0 ? (
                <span
                  className="text-[14px] font-black tabular-nums leading-none"
                  style={{
                    color: isActive ? "#fff" : meta.color,
                    letterSpacing: "-0.05em",
                    textShadow: isActive ? "0 1px 2px rgba(0,0,0,0.2)" : "none",
                  }}
                >
                  {count > 99 ? "99+" : count}
                </span>
              ) : (
                <span className="text-[10px]"
                  style={{ color: isActive ? "rgba(255,255,255,0.3)" : "rgba(0,0,0,0.14)" }}>
                  —
                </span>
              )}

              {/* 지역명 */}
              <span
                className="text-[10px] font-bold leading-none mt-[2px]"
                style={{
                  color: isActive ? "rgba(255,255,255,0.92)" : "rgba(42,26,8,0.6)",
                  letterSpacing: "-0.01em",
                }}
              >
                {region.name}
              </span>
            </div>
          </button>
        );
      })}

      {/* ══ 범례 ══ */}
      <div
        className="absolute bottom-2.5 right-2.5 flex flex-col gap-[5px] rounded-xl px-2.5 py-2"
        style={{
          background: "rgba(255,255,255,0.84)",
          backdropFilter: "blur(14px)",
          border: "1px solid rgba(255,255,255,0.98)",
          boxShadow: "0 2px 10px rgba(0,0,0,0.08)",
        }}
      >
        {(Object.entries(GROUP_META) as [
          keyof typeof GROUP_META,
          (typeof GROUP_META)[keyof typeof GROUP_META]
        ][]).map(([name, meta]) => (
          <div key={name} className="flex items-center gap-1.5">
            <div className="w-[6px] h-[6px] rounded-full flex-shrink-0"
              style={{ backgroundColor: meta.color }} />
            <span className="text-[9px] font-semibold"
              style={{ color: "rgba(55,34,10,0.58)" }}>
              {name}
            </span>
          </div>
        ))}
      </div>

      {/* 바다 이름 */}
      <span className="absolute text-[7.5px] font-semibold pointer-events-none"
        style={{ left: "4%", top: "42%", color: "rgba(70,105,128,0.5)", letterSpacing: "0.06em" }}>
        서해
      </span>
      <span className="absolute text-[7.5px] font-semibold pointer-events-none"
        style={{ right: "2%", top: "32%", color: "rgba(70,105,128,0.5)", letterSpacing: "0.06em" }}>
        동해
      </span>
    </div>
  );
}
