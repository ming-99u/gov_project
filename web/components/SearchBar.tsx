"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
}

export default function SearchBar({ value, onChange }: SearchBarProps) {
  const [localValue, setLocalValue] = useState(value);
  const [focused, setFocused] = useState(false);
  const timerRef = useRef<NodeJS.Timeout>();

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const v = e.target.value;
      setLocalValue(v);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => onChange(v), 300);
    },
    [onChange]
  );

  useEffect(() => {
    setLocalValue(value);
  }, [value]);

  const handleClear = () => {
    setLocalValue("");
    onChange("");
  };

  return (
    <div
      className="relative transition-all duration-200"
      style={{ filter: focused ? "drop-shadow(0 0 0 transparent)" : undefined }}
    >
      {/* 검색 아이콘 */}
      <svg
        className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 transition-colors duration-200"
        style={{ color: focused ? "#D97706" : "#A8A29E" }}
        fill="none" stroke="currentColor" viewBox="0 0 24 24"
      >
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
          d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
      </svg>

      <input
        type="text"
        value={localValue}
        onChange={handleChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder="사업명, 지원대상으로 검색…"
        className="w-full pl-11 pr-10 py-3 text-sm text-stone-800 placeholder-stone-400 rounded-xl bg-white border border-[#E8DDD2] focus:outline-none focus:ring-2 focus:ring-amber-500/15 focus:border-amber-400 transition-all duration-200"
        style={{ letterSpacing: "-0.01em" }}
      />

      {localValue && (
        <button
          onClick={handleClear}
          className="absolute right-3.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-stone-200 hover:bg-stone-300 flex items-center justify-center transition-colors duration-150"
        >
          <svg className="w-2.5 h-2.5 text-stone-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      )}
    </div>
  );
}
