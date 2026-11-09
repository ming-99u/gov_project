"use client";

import { useRouter, usePathname } from "next/navigation";
import { ALL_CATEGORIES, categoryLabel } from "@/lib/constants";

interface RegionCategoryTabsProps {
  activeCat: string;
  counts?: Record<string, number>;
}

export default function RegionCategoryTabs({ activeCat, counts }: RegionCategoryTabsProps) {
  const router = useRouter();
  const pathname = usePathname();

  const handleChange = (cat: string) => {
    if (cat === "전체") {
      router.push(pathname);
    } else {
      router.push(`${pathname}?cat=${encodeURIComponent(cat)}`);
    }
  };

  return (
    <div className="flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-hide">
      {ALL_CATEGORIES.map(({ name, color }) => {
        const isActive = activeCat === name;
        const count = name === "전체" ? undefined : counts?.[name];

        return (
          <button
            key={name}
            onClick={() => handleChange(name)}
            className="flex-shrink-0 flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-all duration-200"
            style={
              isActive
                ? { backgroundColor: `${color}14`, color, border: `1.5px solid ${color}40`, fontWeight: 700 }
                : { background: "transparent", color: "var(--text-muted)", border: "1.5px solid var(--border)", fontWeight: 500 }
            }
          >
            {isActive && (
              <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: color }} />
            )}
            {categoryLabel(name)}
            {count !== undefined && count > 0 && (
              <span
                className="text-[12px] font-bold px-1.5 py-0.5 rounded-full tabular-nums"
                style={
                  isActive
                    ? { backgroundColor: `${color}20`, color }
                    : { backgroundColor: "var(--border)", color: "var(--text-subtle)" }
                }
              >
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
