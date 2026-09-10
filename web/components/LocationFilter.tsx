"use client";

import { REGIONS, SIGUNGU_MAP } from "@/components/RegionMap";

interface LocationFilterProps {
  region: string;
  sigungu: string;
  onRegionChange: (region: string) => void;
  onSigunguChange: (sigungu: string) => void;
}

export default function LocationFilter({
  region, sigungu, onRegionChange, onSigunguChange,
}: LocationFilterProps) {
  const sigunguList = region ? (SIGUNGU_MAP[region] ?? []) : [];
  const regionDisplayName = REGIONS.find((r) => r.filter === region)?.name ?? region;

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <svg className="w-3.5 h-3.5 text-[var(--text-subtle)] flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
          d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
          d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>

      <select
        value={region}
        onChange={(e) => { onRegionChange(e.target.value); onSigunguChange(""); }}
        className="text-xs rounded-lg px-3 py-2 bg-white border border-[var(--border)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)] cursor-pointer transition-all"
      >
        <option value="">전국</option>
        {REGIONS.map((r) => (
          <option key={r.filter} value={r.filter}>{r.name}</option>
        ))}
      </select>

      {region && sigunguList.length > 0 && (
        <>
          <span className="text-[var(--text-subtle)] text-xs">›</span>
          <select
            value={sigungu}
            onChange={(e) => onSigunguChange(e.target.value)}
            className="text-xs rounded-lg px-3 py-2 bg-white border border-[var(--border)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)] cursor-pointer transition-all"
          >
            <option value="">전체 {regionDisplayName}</option>
            {sigunguList.map((sg) => (
              <option key={sg} value={sg}>{sg}</option>
            ))}
          </select>
        </>
      )}

      {region && (
        <button
          onClick={() => { onRegionChange(""); onSigunguChange(""); }}
          className="text-xs text-[var(--text-subtle)] hover:text-[var(--text)] transition-colors px-1"
        >
          × 초기화
        </button>
      )}
    </div>
  );
}
