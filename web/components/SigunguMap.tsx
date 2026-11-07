"use client";

import { SIGUNGU_MAP } from "@/components/RegionMap";

interface Props {
  region: string;           // e.g. "경북"
  color: string;            // hex
  glow: string;             // rgba
  regionDisplayName: string;
  selectedSigungu?: string;
  onSelect: (sigungu: string) => void;
  onBack: () => void;
  onShowAll: () => void;
}

export default function SigunguMap({
  region,
  color,
  glow,
  regionDisplayName,
  selectedSigungu = "",
  onSelect,
  onBack,
  onShowAll,
}: Props) {
  const items = SIGUNGU_MAP[region] ?? [];

  return (
    <div
      className="rounded-2xl overflow-hidden"
      style={{ background: "linear-gradient(150deg, #ede0d0 0%, #d8bfa0 100%)" }}
    >
      <div
        style={{
          backgroundImage: "radial-gradient(circle, rgba(124,92,78,0.09) 1px, transparent 1px)",
          backgroundSize: "18px 18px",
        }}
      >
        {/* 헤더 */}
        <div className="flex items-center justify-between px-3 pt-3 pb-2">
          <button
            onClick={onBack}
            className="flex items-center gap-1 text-[12px] font-semibold px-2.5 py-1.5 rounded-lg transition-all"
            style={{
              backgroundColor: "rgba(255,255,255,0.65)",
              color: "rgba(80,50,24,0.8)",
              border: "1.5px solid rgba(124,92,78,0.18)",
            }}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLButtonElement).style.backgroundColor = "rgba(255,255,255,0.92)";
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLButtonElement).style.backgroundColor = "rgba(255,255,255,0.65)";
            }}
          >
            ← 전체 지도
          </button>
          <div
            className="text-[12px] font-bold px-2.5 py-1 rounded-full"
            style={{ backgroundColor: color, color: "#fff" }}
          >
            {regionDisplayName}
          </div>
        </div>

        {/* 전체 시도 버튼 */}
        <div className="px-3 pb-2">
          <button
            onClick={onShowAll}
            className="w-full py-2.5 rounded-xl text-[12px] font-bold transition-all"
            style={{
              backgroundColor: !selectedSigungu ? color : "rgba(255,255,255,0.65)",
              border: `1.5px solid ${!selectedSigungu ? color : "rgba(124,92,78,0.18)"}`,
              color: !selectedSigungu ? "#fff" : "rgba(56,34,14,0.8)",
              boxShadow: !selectedSigungu ? `0 3px 12px ${glow}` : "0 1px 4px rgba(124,92,78,0.07)",
              transform: !selectedSigungu ? "translateY(-1px)" : "none",
            }}
          >
            전체 {regionDisplayName}
          </button>
        </div>

        {/* 시군구 pill 그리드 */}
        <div
          className="px-3 pb-3 grid grid-cols-3 gap-1.5 overflow-y-auto scrollbar-hide"
          style={{ maxHeight: "54vh" }}
        >
          {items.map((name) => {
            const isSelected = selectedSigungu === name;
            return (
              <button
                key={name}
                onClick={() => onSelect(name)}
                className="py-2 px-1 rounded-xl text-center transition-all duration-150"
                style={{
                  backgroundColor: isSelected ? color : "rgba(255,255,255,0.65)",
                  border: `1.5px solid ${isSelected ? color : "rgba(124,92,78,0.18)"}`,
                  boxShadow: isSelected
                    ? `0 3px 10px ${glow}`
                    : "0 1px 3px rgba(124,92,78,0.06)",
                  transform: isSelected ? "translateY(-1px) scale(1.03)" : "none",
                }}
              >
                <span
                  className="text-[12px] font-semibold leading-tight block"
                  style={{
                    color: isSelected ? "#fff" : "rgba(56,34,14,0.82)",
                    wordBreak: "keep-all",
                  }}
                >
                  {name}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
