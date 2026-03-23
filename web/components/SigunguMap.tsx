"use client";

import { useState } from "react";

export interface SigunguItem {
  name: string;
  x: number; // % from left (지도 기준 좌측)
  y: number; // % from top
}

// 각 시도별 시군구 위치 (지리적 배치 근사값)
export const SIGUNGU_POSITIONS: Record<string, SigunguItem[]> = {
  서울: [
    { name: "도봉구",    x: 50, y:  4 },
    { name: "노원구",    x: 63, y:  9 },
    { name: "강북구",    x: 48, y: 11 },
    { name: "중랑구",    x: 72, y: 20 },
    { name: "성북구",    x: 55, y: 18 },
    { name: "동대문구",  x: 61, y: 27 },
    { name: "은평구",    x: 32, y: 18 },
    { name: "종로구",    x: 46, y: 30 },
    { name: "광진구",    x: 73, y: 34 },
    { name: "서대문구",  x: 37, y: 29 },
    { name: "성동구",    x: 63, y: 37 },
    { name: "중구",      x: 50, y: 40 },
    { name: "마포구",    x: 35, y: 44 },
    { name: "용산구",    x: 50, y: 52 },
    { name: "강동구",    x: 80, y: 50 },
    { name: "강서구",    x: 16, y: 42 },
    { name: "양천구",    x: 23, y: 52 },
    { name: "송파구",    x: 73, y: 60 },
    { name: "영등포구",  x: 36, y: 58 },
    { name: "구로구",    x: 23, y: 63 },
    { name: "동작구",    x: 46, y: 65 },
    { name: "강남구",    x: 63, y: 66 },
    { name: "금천구",    x: 31, y: 71 },
    { name: "관악구",    x: 40, y: 76 },
    { name: "서초구",    x: 52, y: 75 },
  ],
  인천: [
    { name: "강화군",    x:  8, y: 22 },
    { name: "옹진군",    x:  4, y: 52 },
    { name: "서구",      x: 28, y: 38 },
    { name: "계양구",    x: 38, y: 32 },
    { name: "부평구",    x: 38, y: 46 },
    { name: "중구",      x: 30, y: 60 },
    { name: "동구",      x: 40, y: 58 },
    { name: "미추홀구",  x: 42, y: 68 },
    { name: "남동구",    x: 52, y: 68 },
    { name: "연수구",    x: 40, y: 78 },
  ],
  경기: [
    { name: "연천군",    x: 44,  y:  4 },
    { name: "동두천시",  x: 52,  y: 12 },
    { name: "포천시",    x: 60,  y: 12 },
    { name: "양주시",    x: 46,  y: 20 },
    { name: "가평군",    x: 74,  y: 18 },
    { name: "파주시",    x: 26,  y: 20 },
    { name: "고양시",    x: 34,  y: 30 },
    { name: "의정부시",  x: 52,  y: 26 },
    { name: "남양주시",  x: 64,  y: 28 },
    { name: "양평군",    x: 80,  y: 38 },
    { name: "구리시",    x: 60,  y: 36 },
    { name: "하남시",    x: 64,  y: 44 },
    { name: "광주시",    x: 68,  y: 50 },
    { name: "부천시",    x: 24,  y: 46 },
    { name: "광명시",    x: 28,  y: 56 },
    { name: "과천시",    x: 36,  y: 58 },
    { name: "성남시",    x: 48,  y: 56 },
    { name: "안양시",    x: 32,  y: 64 },
    { name: "의왕시",    x: 36,  y: 70 },
    { name: "군포시",    x: 28,  y: 72 },
    { name: "수원시",    x: 40,  y: 74 },
    { name: "용인시",    x: 52,  y: 70 },
    { name: "이천시",    x: 64,  y: 64 },
    { name: "여주시",    x: 72,  y: 58 },
    { name: "시흥시",    x: 20,  y: 66 },
    { name: "안산시",    x: 16,  y: 74 },
    { name: "화성시",    x: 24,  y: 82 },
    { name: "오산시",    x: 36,  y: 82 },
    { name: "평택시",    x: 28,  y: 90 },
    { name: "안성시",    x: 46,  y: 86 },
    { name: "김포시",    x: 14,  y: 44 },
  ],
  강원: [
    { name: "철원군",    x: 24, y: 10 },
    { name: "화천군",    x: 40, y: 12 },
    { name: "양구군",    x: 52, y: 14 },
    { name: "인제군",    x: 58, y: 22 },
    { name: "고성군",    x: 66, y: 10 },
    { name: "속초시",    x: 70, y: 18 },
    { name: "양양군",    x: 72, y: 28 },
    { name: "춘천시",    x: 34, y: 26 },
    { name: "홍천군",    x: 50, y: 32 },
    { name: "강릉시",    x: 76, y: 38 },
    { name: "횡성군",    x: 44, y: 42 },
    { name: "평창군",    x: 58, y: 44 },
    { name: "동해시",    x: 78, y: 50 },
    { name: "원주시",    x: 34, y: 54 },
    { name: "영월군",    x: 48, y: 56 },
    { name: "정선군",    x: 62, y: 54 },
    { name: "삼척시",    x: 76, y: 62 },
    { name: "태백시",    x: 66, y: 64 },
  ],
  충북: [
    { name: "음성군",    x: 24, y: 26 },
    { name: "충주시",    x: 44, y: 22 },
    { name: "제천시",    x: 62, y: 20 },
    { name: "단양군",    x: 68, y: 12 },
    { name: "진천군",    x: 22, y: 38 },
    { name: "증평군",    x: 32, y: 34 },
    { name: "괴산군",    x: 44, y: 38 },
    { name: "청주시",    x: 28, y: 52 },
    { name: "보은군",    x: 42, y: 58 },
    { name: "옥천군",    x: 30, y: 68 },
    { name: "영동군",    x: 38, y: 78 },
  ],
  충남: [
    { name: "당진시",    x: 20, y: 12 },
    { name: "서산시",    x: 10, y: 22 },
    { name: "태안군",    x:  4, y: 30 },
    { name: "아산시",    x: 38, y: 22 },
    { name: "천안시",    x: 46, y: 28 },
    { name: "예산군",    x: 28, y: 32 },
    { name: "홍성군",    x: 18, y: 40 },
    { name: "청양군",    x: 30, y: 48 },
    { name: "공주시",    x: 44, y: 46 },
    { name: "보령시",    x: 14, y: 54 },
    { name: "부여군",    x: 32, y: 58 },
    { name: "계룡시",    x: 46, y: 58 },
    { name: "논산시",    x: 38, y: 66 },
    { name: "서천군",    x: 22, y: 70 },
    { name: "금산군",    x: 48, y: 70 },
  ],
  세종: [
    { name: "세종시",    x: 50, y: 50 },
  ],
  대전: [
    { name: "유성구",    x: 28, y: 28 },
    { name: "대덕구",    x: 58, y: 24 },
    { name: "동구",      x: 62, y: 40 },
    { name: "중구",      x: 44, y: 46 },
    { name: "서구",      x: 28, y: 56 },
  ],
  경북: [
    { name: "봉화군",    x: 52, y:  6 },
    { name: "울진군",    x: 84, y:  8 },
    { name: "영양군",    x: 68, y: 14 },
    { name: "영주시",    x: 42, y: 14 },
    { name: "안동시",    x: 54, y: 22 },
    { name: "영덕군",    x: 82, y: 24 },
    { name: "예천군",    x: 40, y: 26 },
    { name: "의성군",    x: 58, y: 30 },
    { name: "청송군",    x: 70, y: 26 },
    { name: "문경시",    x: 26, y: 22 },
    { name: "상주시",    x: 34, y: 34 },
    { name: "포항시",    x: 80, y: 36 },
    { name: "구미시",    x: 30, y: 46 },
    { name: "칠곡군",    x: 44, y: 48 },
    { name: "영천시",    x: 66, y: 48 },
    { name: "경주시",    x: 74, y: 54 },
    { name: "성주군",    x: 36, y: 56 },
    { name: "김천시",    x: 22, y: 48 },
    { name: "고령군",    x: 40, y: 64 },
    { name: "경산시",    x: 56, y: 58 },
    { name: "청도군",    x: 56, y: 68 },
    { name: "울릉군",    x: 96, y:  4 },
  ],
  대구: [
    { name: "북구",      x: 42, y: 22 },
    { name: "동구",      x: 62, y: 28 },
    { name: "중구",      x: 48, y: 40 },
    { name: "서구",      x: 30, y: 44 },
    { name: "수성구",    x: 60, y: 52 },
    { name: "달서구",    x: 28, y: 60 },
    { name: "달성군",    x: 20, y: 72 },
  ],
  울산: [
    { name: "북구",      x: 40, y: 16 },
    { name: "동구",      x: 68, y: 32 },
    { name: "중구",      x: 44, y: 36 },
    { name: "울주군",    x: 26, y: 56 },
    { name: "남구",      x: 46, y: 58 },
  ],
  부산: [
    { name: "기장군",    x: 76, y: 18 },
    { name: "금정구",    x: 52, y: 22 },
    { name: "동래구",    x: 56, y: 34 },
    { name: "해운대구",  x: 72, y: 34 },
    { name: "북구",      x: 32, y: 32 },
    { name: "부산진구",  x: 48, y: 42 },
    { name: "연제구",    x: 58, y: 46 },
    { name: "수영구",    x: 68, y: 50 },
    { name: "사상구",    x: 26, y: 44 },
    { name: "동구",      x: 56, y: 54 },
    { name: "강서구",    x: 12, y: 54 },
    { name: "남구",      x: 54, y: 64 },
    { name: "사하구",    x: 26, y: 64 },
    { name: "서구",      x: 38, y: 62 },
    { name: "중구",      x: 46, y: 68 },
    { name: "영도구",    x: 42, y: 78 },
  ],
  경남: [
    { name: "거창군",    x: 24, y: 14 },
    { name: "함양군",    x: 14, y: 26 },
    { name: "합천군",    x: 38, y: 24 },
    { name: "창녕군",    x: 54, y: 22 },
    { name: "밀양시",    x: 64, y: 24 },
    { name: "산청군",    x: 18, y: 42 },
    { name: "의령군",    x: 44, y: 38 },
    { name: "양산시",    x: 70, y: 42 },
    { name: "진주시",    x: 20, y: 56 },
    { name: "함안군",    x: 46, y: 52 },
    { name: "창원시",    x: 48, y: 62 },
    { name: "김해시",    x: 58, y: 56 },
    { name: "하동군",    x: 10, y: 62 },
    { name: "사천시",    x: 18, y: 68 },
    { name: "고성군",    x: 32, y: 70 },
    { name: "통영시",    x: 34, y: 80 },
    { name: "남해군",    x: 20, y: 78 },
    { name: "거제시",    x: 46, y: 84 },
  ],
  전북: [
    { name: "군산시",    x: 16, y: 16 },
    { name: "부안군",    x:  8, y: 36 },
    { name: "익산시",    x: 28, y: 22 },
    { name: "김제시",    x: 22, y: 38 },
    { name: "완주군",    x: 40, y: 28 },
    { name: "전주시",    x: 32, y: 38 },
    { name: "진안군",    x: 58, y: 28 },
    { name: "무주군",    x: 66, y: 20 },
    { name: "정읍시",    x: 22, y: 54 },
    { name: "임실군",    x: 44, y: 48 },
    { name: "장수군",    x: 60, y: 44 },
    { name: "순창군",    x: 36, y: 62 },
    { name: "남원시",    x: 50, y: 60 },
    { name: "고창군",    x: 14, y: 58 },
  ],
  광주: [
    { name: "북구",      x: 42, y: 20 },
    { name: "동구",      x: 60, y: 38 },
    { name: "광산구",    x: 20, y: 46 },
    { name: "서구",      x: 30, y: 60 },
    { name: "남구",      x: 52, y: 62 },
  ],
  전남: [
    { name: "영광군",    x: 14, y:  8 },
    { name: "장성군",    x: 26, y: 14 },
    { name: "담양군",    x: 36, y: 16 },
    { name: "곡성군",    x: 48, y: 22 },
    { name: "구례군",    x: 58, y: 28 },
    { name: "함평군",    x: 16, y: 24 },
    { name: "나주시",    x: 26, y: 30 },
    { name: "화순군",    x: 40, y: 34 },
    { name: "광양시",    x: 62, y: 36 },
    { name: "무안군",    x: 12, y: 38 },
    { name: "영암군",    x: 24, y: 46 },
    { name: "보성군",    x: 44, y: 48 },
    { name: "순천시",    x: 56, y: 44 },
    { name: "여수시",    x: 66, y: 56 },
    { name: "목포시",    x:  8, y: 54 },
    { name: "신안군",    x:  4, y: 52 },
    { name: "강진군",    x: 28, y: 58 },
    { name: "장흥군",    x: 36, y: 64 },
    { name: "고흥군",    x: 52, y: 60 },
    { name: "해남군",    x: 18, y: 70 },
    { name: "완도군",    x: 30, y: 76 },
    { name: "진도군",    x:  8, y: 72 },
  ],
  제주도: [
    { name: "제주시",    x: 34, y: 34 },
    { name: "서귀포시",  x: 56, y: 72 },
  ],
};

interface Props {
  region: string;           // e.g. "경북"
  color: string;            // hex
  glow: string;             // rgba
  regionDisplayName: string;
  onSelect: (sigungu: string) => void;
  onBack: () => void;
  onShowAll: () => void;
}

export default function SigunguMap({
  region,
  color,
  glow,
  regionDisplayName,
  onSelect,
  onBack,
  onShowAll,
}: Props) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const items = SIGUNGU_POSITIONS[region] ?? [];

  const handleClick = (name: string) => {
    setSelected(name);
    onSelect(name);
  };

  return (
    <div className="relative w-full" style={{ paddingBottom: "112%" }}>
      {/* 배경 */}
      <div className="absolute inset-0 rounded-3xl overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800" />
        <div
          className="absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage: "radial-gradient(circle, #ffffff 1px, transparent 1px)",
            backgroundSize: "22px 22px",
          }}
        />
        {/* 지역 색상 빛 번짐 */}
        <div
          className="absolute top-0 left-1/2 -translate-x-1/2 w-64 h-32 rounded-full blur-3xl"
          style={{ backgroundColor: color, opacity: 0.08 }}
        />
      </div>

      {/* 뒤로 가기 버튼 */}
      <button
        onClick={onBack}
        className="absolute top-3 left-3 z-30 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl transition-colors"
        style={{
          backgroundColor: "rgba(255,255,255,0.08)",
          color: "rgba(255,255,255,0.55)",
        }}
        onMouseEnter={(e) => {
          (e.currentTarget as HTMLButtonElement).style.backgroundColor = "rgba(255,255,255,0.14)";
          (e.currentTarget as HTMLButtonElement).style.color = "#fff";
        }}
        onMouseLeave={(e) => {
          (e.currentTarget as HTMLButtonElement).style.backgroundColor = "rgba(255,255,255,0.08)";
          (e.currentTarget as HTMLButtonElement).style.color = "rgba(255,255,255,0.55)";
        }}
      >
        <span className="text-[11px] font-medium">← 전체 지도</span>
      </button>

      {/* 지역명 뱃지 */}
      <div
        className="absolute top-3 right-3 z-30 px-2.5 py-1 rounded-full text-[11px] font-bold"
        style={{ backgroundColor: color, color: "#fff" }}
      >
        {regionDisplayName}
      </div>

      {/* 시군구 버블 */}
      {items.map((item) => {
        const isSelected = selected === item.name;
        const isHovered = hovered === item.name;
        const active = isSelected || isHovered;

        return (
          <button
            key={item.name}
            onClick={() => handleClick(item.name)}
            onMouseEnter={() => setHovered(item.name)}
            onMouseLeave={() => setHovered(null)}
            aria-label={`${item.name} 선택`}
            className="absolute"
            style={{
              left: `${item.x}%`,
              top: `${item.y}%`,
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
                width: 42,
                height: 42,
                backgroundColor: active
                  ? color
                  : "rgba(255,255,255,0.07)",
                border: `2px solid ${
                  active ? color : "rgba(255,255,255,0.16)"
                }`,
                boxShadow: isSelected
                  ? `0 0 0 3px ${glow}, 0 0 18px ${glow}, 0 0 36px ${glow}`
                  : isHovered
                  ? `0 0 0 2px ${glow}, 0 0 10px ${glow}`
                  : "none",
                transition: "all 0.2s ease",
              }}
            >
              <span
                className="text-[9.5px] font-bold leading-tight text-center select-none px-0.5"
                style={{
                  color: active ? "#fff" : "rgba(255,255,255,0.55)",
                  transition: "color 0.2s ease",
                  wordBreak: "keep-all",
                }}
              >
                {item.name.replace(/(시|군|구)$/, "\n$1")}
              </span>
            </div>
          </button>
        );
      })}

      {/* 하단 전체 보기 버튼 */}
      <button
        onClick={onShowAll}
        className="absolute bottom-3 left-3 right-3 z-20 py-2 rounded-2xl text-[11px] font-semibold transition-colors"
        style={{
          backgroundColor: "rgba(255,255,255,0.08)",
          color: "rgba(255,255,255,0.6)",
          border: "1px solid rgba(255,255,255,0.14)",
        }}
        onMouseEnter={(e) => {
          (e.currentTarget as HTMLButtonElement).style.backgroundColor = "rgba(255,255,255,0.14)";
          (e.currentTarget as HTMLButtonElement).style.color = "#fff";
        }}
        onMouseLeave={(e) => {
          (e.currentTarget as HTMLButtonElement).style.backgroundColor = "rgba(255,255,255,0.08)";
          (e.currentTarget as HTMLButtonElement).style.color = "rgba(255,255,255,0.6)";
        }}
      >
        전체 {regionDisplayName} 보기 →
      </button>
    </div>
  );
}
