/**
 * 카테고리 아이콘 — 이모지 대신 단색 라인 아이콘.
 * 이모지는 OS·브라우저마다 모양이 달라 통일감을 깨뜨린다.
 */
const PATHS: Record<string, string> = {
  전체: "M4 6h16M4 12h16M4 18h16",
  // 하트 — 출산
  출산: "M20.8 6.6a5 5 0 00-7.1 0L12 8.3l-1.7-1.7a5 5 0 10-7.1 7.1L12 22l8.8-8.3a5 5 0 000-7.1z",
  // 아이 실루엣 — 육아
  육아: "M12 8a3 3 0 100-6 3 3 0 000 6zM7 22v-5a5 5 0 0110 0v5M9 22v-3M15 22v-3",
  // 학사모 — 청년
  청년: "M12 4L2 9l10 5 10-5-10-5zM5 11v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5",
  // 집 — 주거
  주거: "M3 10.5L12 3l9 7.5M5.5 9.5V20h13V9.5M10 20v-6h4v6",
  // 로켓 — 창업
  창업: "M12 2c3.5 2.2 5.5 6 5.5 10l-2.5 3h-6L6.5 12C6.5 8 8.5 4.2 12 2zM12 11a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM9 18c-1 1.5-1 3-1 4 1.3 0 2.7-.4 4-1.5M15 18c1 1.5 1 3 1 4-1.3 0-2.7-.4-4-1.5",
  // 두 손 — 기타복지
  기타복지: "M12 21s-7-4.4-9-8.3C1.5 9.6 3.3 6 6.6 6c2 0 3.4 1.2 4.2 2.3l1.2 1.6 1.2-1.6C14 7.2 15.4 6 17.4 6c3.3 0 5.1 3.6 3.6 6.7C19 16.6 12 21 12 21z",
};

export default function CategoryIcon({
  name,
  className = "w-3.5 h-3.5",
}: {
  name: string;
  className?: string;
}) {
  const d = PATHS[name] ?? PATHS["기타복지"];
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}
