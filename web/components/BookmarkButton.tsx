"use client";
import { track } from "@/lib/track";

import { useBookmarks } from "./BookmarkProvider";

/** 찜 하트 버튼 — 카드(링크) 안에 있어도 이동하지 않도록 클릭을 막는다 */
export default function BookmarkButton({
  programId,
  name,
  size = "sm",
}: {
  programId: string;
  name: string;
  size?: "sm" | "lg";
}) {
  const { has, toggle } = useBookmarks();
  const on = has(programId);
  const label = on ? `${name} 찜 해제` : `${name} 찜하기`;

  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      title={on ? "찜 해제" : "찜하기 — 마감 전에 알려드려요"}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        track("bookmark", { action: on ? "remove" : "add" });
        toggle(programId);
      }}
      className={`bookmark-btn ${size === "lg" ? "bookmark-btn-lg" : ""} ${on ? "is-on" : ""}`}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.9}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.4 4.5 7 4.5c2 0 3.3 1.1 5 3 1.7-1.9 3-3 5-3 3.6 0 5.6 3.5 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2z" />
      </svg>
      {size === "lg" && <span>{on ? "찜했어요" : "찜하기"}</span>}
    </button>
  );
}
