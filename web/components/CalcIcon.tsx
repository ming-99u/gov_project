/**
 * 생활 계산기 아이콘 — 이모지 대신 단색 라인 아이콘.
 */
const PATHS: Record<string, string> = {
  // 서류가방 — 퇴직금
  severance: "M4 8h16v11a1 1 0 01-1 1H5a1 1 0 01-1-1V8zM9 8V6a2 2 0 012-2h2a2 2 0 012 2v2M4 13h16",
  // 문서 — 실업급여
  unemployment: "M7 3h7l5 5v13a1 1 0 01-1 1H7a1 1 0 01-1-1V4a1 1 0 011-1zM14 3v5h5M9 13h6M9 17h4",
  // 건물 — 청약
  apartment: "M4 21V6a1 1 0 011-1h7a1 1 0 011 1v15M13 21V10h6a1 1 0 011 1v10M3 21h18M7 9h2M7 13h2M7 17h2M16 14h2M16 18h2",
  // 의료 십자 — 건강보험
  "health-insurance": "M4 7h16a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V8a1 1 0 011-1zM9 7V5a1 1 0 011-1h4a1 1 0 011 1v2M12 11v5M9.5 13.5h5",
  // 아이 — 육아휴직
  "parental-leave": "M12 8a3 3 0 100-6 3 3 0 000 6zM7 22v-5a5 5 0 0110 0v5M9 22v-3M15 22v-3",
  // 막대 그래프 — 복지 진단
  welfare: "M4 20h16M7 20v-6M12 20V8M17 20v-9",
};

export default function CalcIcon({
  name,
  className = "w-5 h-5",
}: {
  name: string;
  className?: string;
}) {
  const d = PATHS[name] ?? PATHS.welfare;
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}
