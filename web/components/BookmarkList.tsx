"use client";

/** 마이페이지 "찜한 지원" — 마감 임박 순, 마감 지난 건 흐리게.
 *  로그인: DB(/api/bookmarks) / 비로그인: 브라우저에 저장된 id 로 공개 정보만 조회(/api/programs/by-ids) */
import Link from "next/link";
import { useEffect, useState } from "react";
import { useBookmarks } from "./BookmarkProvider";
import { daysUntil, dDayLabel, deadlineEnd } from "@/lib/deadline";
import { plainText } from "@/lib/site";

interface Item {
  id: string;
  fields: { 사업명: string; 카테고리: string; 지원금액: string; 마감일?: string; 슬러그?: string; 공식URL?: string };
  applicationEnd: string | null;
}

export default function BookmarkList() {
  const { has, toggle, count, ids, loggedIn } = useBookmarks();
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState(false);

  // 찜 개수가 바뀌면(다른 화면에서 추가·해제) 목록을 다시 받는다
  useEffect(() => {
    const url = loggedIn ? "/api/bookmarks?full=1" : `/api/programs/by-ids?ids=${encodeURIComponent([...ids].reverse().join(","))}`;
    if (!loggedIn && ids.length === 0) { setItems([]); return; }
    fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setItems(d.programs ?? []))
      .catch(() => setError(true));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- ids 는 count 가 바뀔 때만 바뀐다
  }, [count, loggedIn]);

  const rows = (items ?? [])
    .map((it) => {
      const end = deadlineEnd(it.applicationEnd, it.fields.마감일);
      return { it, days: end ? daysUntil(end) : null };
    })
    // 진행 중(가까운 마감 순) → 상시 → 마감됨
    .sort((a, b) => rank(a.days) - rank(b.days));

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-sm">
      <div className="mb-1.5 flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-[var(--text)]">찜한 지원</h2>
        {items && <span className="text-xs text-[var(--text-subtle)]">{items.length}건</span>}
      </div>
      <p className="mb-4 text-xs text-[var(--text-subtle)]">
        {loggedIn
          ? "마감 7일 전과 하루 전에 알림을 보내드려요. (상시 모집은 알림이 없어요)"
          : "이 브라우저에 저장된 찜이에요. 로그인하면 다른 기기에서도 보이고 마감 전에 알려드려요."}
      </p>

      {error ? (
        <p className="py-6 text-center text-sm text-[var(--text-muted)]">찜 목록을 불러오지 못했어요.</p>
      ) : items === null ? (
        <div className="space-y-2">{[0, 1].map((i) => <div key={i} className="skeleton-shimmer h-14 rounded-xl" />)}</div>
      ) : rows.length === 0 ? (
        <p className="py-6 text-center text-sm leading-relaxed text-[var(--text-muted)]">
          아직 찜한 지원이 없어요.
          <br />
          지원사업 카드의 ♡ 를 누르면 여기에 모여요.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--border)]">
          {rows.map(({ it, days }) => {
            const f = it.fields;
            const closed = days !== null && days < 0;
            const href = f.슬러그 ? `/post/${encodeURIComponent(f.슬러그)}` : f.공식URL;
            return (
              <li key={it.id} className={`flex items-center gap-3 py-3 ${closed ? "opacity-50" : ""}`}>
                <span
                  className={`w-[62px] shrink-0 text-center text-[11.5px] font-bold ${
                    days !== null && days >= 0 && days <= 7 ? "text-[var(--danger)]" : "text-[var(--text-subtle)]"
                  }`}
                >
                  {dDayLabel(days)}
                </span>
                <div className="min-w-0 flex-1">
                  {href ? (
                    <Link href={href} className="line-clamp-1 text-sm font-semibold text-[var(--text)] hover:underline">
                      {f.사업명}
                    </Link>
                  ) : (
                    <p className="line-clamp-1 text-sm font-semibold text-[var(--text)]">{f.사업명}</p>
                  )}
                  <p className="line-clamp-1 text-xs text-[var(--text-subtle)]">
                    {f.카테고리} · {plainText(f.지원금액) || "지원 내용은 공고 확인"}
                  </p>
                </div>
                {has(it.id) && (
                  <button
                    type="button"
                    onClick={() => toggle(it.id)}
                    className="shrink-0 text-xs text-[var(--text-subtle)] hover:text-[var(--text)]"
                    aria-label={`${f.사업명} 찜 해제`}
                  >
                    해제
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function rank(days: number | null): number {
  if (days === null) return 10_000;
  if (days < 0) return 20_000 - days;
  return days;
}
