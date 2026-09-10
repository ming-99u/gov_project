"use client";

const CATEGORIES = ["전체", "출산", "육아", "청년", "주거", "창업", "기타복지"];

const CATEGORY_COLORS: Record<string, string> = {
  전체:     "#8B5E3C",
  출산:     "#C0506A",
  육아:     "#5A8A5A",
  청년:     "#4A7A9A",
  주거:     "#C49030",
  창업:     "#7A4A80",
  기타복지: "#7A6050",
};

interface CategoryTabsProps {
  active: string;
  onChange: (cat: string) => void;
  counts?: Record<string, number>;
}

export default function CategoryTabs({ active, onChange, counts }: CategoryTabsProps) {
  return (
    <div className="flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-hide">
      {CATEGORIES.map((cat) => {
        const isActive = active === cat;
        const color = CATEGORY_COLORS[cat];
        const count = cat === "전체" ? undefined : counts?.[cat];

        return (
          <button
            key={cat}
            onClick={() => onChange(cat)}
            className="flex-shrink-0 flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-all duration-200"
            style={
              isActive
                ? {
                    backgroundColor: `${color}14`,
                    color: color,
                    border: `1.5px solid ${color}40`,
                    fontWeight: 700,
                    letterSpacing: "-0.01em",
                    boxShadow: `0 1px 4px ${color}18`,
                  }
                : {
                    background: "transparent",
                    color: "var(--text-muted)",
                    border: "1.5px solid var(--border)",
                    fontWeight: 500,
                    letterSpacing: "-0.01em",
                  }
            }
          >
            {isActive && (
              <span
                className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                style={{ backgroundColor: color }}
              />
            )}
            {cat}
            {count !== undefined && count > 0 && (
              <span
                className="text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums"
                style={
                  isActive
                    ? { backgroundColor: `${color}20`, color: color }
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
