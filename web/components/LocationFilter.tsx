"use client";

import { REGIONS, GROUP_META, SIGUNGU_MAP } from "@/components/RegionMap";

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
  const regionMeta = region
    ? GROUP_META[REGIONS.find((r) => r.filter === region)?.group ?? "수도권"]
    : null;
  const regionDisplayName = REGIONS.find((r) => r.filter === region)?.name ?? region;

  return (
    <div className="space-y-2">
      {/* 시도 선택 */}
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
        <button
          onClick={() => { onRegionChange(""); onSigunguChange(""); }}
          className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all ${
            !region
              ? "bg-slate-800 text-white shadow-sm"
              : "bg-gray-100 text-gray-600 hover:bg-gray-200"
          }`}
        >
          전국
        </button>
        {REGIONS.map((r) => {
          const isActive = region === r.filter;
          const color = GROUP_META[r.group].color;
          return (
            <button
              key={r.filter}
              onClick={() => {
                if (region === r.filter) return;
                onRegionChange(r.filter);
                onSigunguChange("");
              }}
              className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all ${
                isActive
                  ? "text-white shadow-sm"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
              style={isActive ? { backgroundColor: color } : {}}
            >
              {r.name}
            </button>
          );
        })}
      </div>

      {/* 시군구 선택 (시도 선택 시에만 표시) */}
      {region && sigunguList.length > 0 && regionMeta && (
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
          <button
            onClick={() => onSigunguChange("")}
            className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all ${
              !sigungu
                ? "text-white shadow-sm"
                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
            style={!sigungu ? { backgroundColor: regionMeta.color } : {}}
          >
            전체 {regionDisplayName}
          </button>
          {sigunguList.map((sg) => {
            const isActive = sigungu === sg;
            return (
              <button
                key={sg}
                onClick={() => onSigunguChange(sg)}
                className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all ${
                  isActive
                    ? "text-white shadow-sm"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
                style={isActive ? { backgroundColor: regionMeta.color } : {}}
              >
                {sg}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
