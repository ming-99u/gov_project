"use client";

const CATEGORIES = ["전체", "출산", "육아", "청년", "주거", "창업", "기타복지"];

const CATEGORY_COLORS: Record<string, string> = {
  전체:     "#2563eb",
  출산:     "#e91e8c",
  육아:     "#10b981",
  청년:     "#3b82f6",
  주거:     "#f59e0b",
  창업:     "#7c3aed",
  기타복지: "#64748b",
};

interface CategoryTabsProps {
  active: string;
  onChange: (cat: string) => void;
  counts?: Record<string, number>;
}

export default function CategoryTabs({ active, onChange, counts }: CategoryTabsProps) {
  return (
    <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-hide">
      {CATEGORIES.map((cat) => {
        const isActive = active === cat;
        const color = CATEGORY_COLORS[cat];
        const count = cat === "전체" ? undefined : counts?.[cat];

        return (
          <button
            key={cat}
            onClick={() => onChange(cat)}
            className="flex-shrink-0 px-3.5 py-1.5 rounded-full text-xs font-medium transition-all"
            style={
              isActive
                ? {
                    backgroundColor: `${color}15`,
                    color: color,
                    border: `1px solid ${color}35`,
                    fontWeight: 600,
                  }
                : {
                    background: "#f8fafc",
                    color: "#64748b",
                    border: "1px solid #e2e8f0",
                  }
            }
          >
            {cat}
            {count !== undefined && (
              <span className="ml-1.5 opacity-60">{count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
