"use client";

import { REGIONS, SIGUNGU_MAP } from "@/components/RegionMap";

interface LocationFilterProps {
  region: string;
  sigungu: string;
  onRegionChange: (region: string) => void;
  onSigunguChange: (sigungu: string) => void;
}

export default function LocationFilter({
  region,
  sigungu,
  onRegionChange,
  onSigunguChange,
}: LocationFilterProps) {
  const sigunguList = region ? (SIGUNGU_MAP[region] ?? []) : [];
  const regionDisplayName = REGIONS.find((r) => r.filter === region)?.name ?? region;

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <span className="text-gray-400 text-sm">📍</span>

      {/* 시도 드롭다운 */}
      <select
        value={region}
        onChange={(e) => {
          onRegionChange(e.target.value);
          onSigunguChange("");
        }}
        className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-slate-300 cursor-pointer text-gray-700"
      >
        <option value="">전국</option>
        {REGIONS.map((r) => (
          <option key={r.filter} value={r.filter}>
            {r.name}
          </option>
        ))}
      </select>

      {/* 시군구 드롭다운 (시도 선택 시에만) */}
      {region && sigunguList.length > 0 && (
        <>
          <span className="text-gray-300 text-sm">›</span>
          <select
            value={sigungu}
            onChange={(e) => onSigunguChange(e.target.value)}
            className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-slate-300 cursor-pointer text-gray-700"
          >
            <option value="">전체 {regionDisplayName}</option>
            {sigunguList.map((sg) => (
              <option key={sg} value={sg}>
                {sg}
              </option>
            ))}
          </select>
        </>
      )}

      {/* 초기화 버튼 */}
      {region && (
        <button
          onClick={() => { onRegionChange(""); onSigunguChange(""); }}
          className="text-xs text-gray-400 hover:text-gray-600 transition-colors px-1"
        >
          × 초기화
        </button>
      )}
    </div>
  );
}
