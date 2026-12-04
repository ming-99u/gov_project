"use client";

/**
 * '내 캘린더에 마감일 저장' — 구글 캘린더에 바로 넣거나 애플 캘린더용 .ics 파일로 내려받는다.
 *
 * 서버에서 아무것도 만들지 않는다(정적 캐시 유지). 마감일이 없거나 형식이 이상하면 스스로 그리지 않는다.
 * 알림(3일 전·1일 전)은 .ics 에만 들어간다 — 구글 캘린더 주소에는 알림 파라미터가 없어서,
 * 구글 캘린더로 넣은 뒤에는 알림을 직접 정해야 한다는 것을 버튼 아래에 적는다.
 *
 * 2026-12-04: 휴대폰에서 선택지가 하단 고정 메뉴(.mobile-nav, z-index 40) 뒤로 깔려
 * "눌러도 아무 일 없는 버튼"으로 보였다. 제목 카드의 버튼은 화면 아래쪽에 있어 선택지를 그 아래로
 * 펼치면 화면 밖으로 나가므로, 휴대폰은 **하단 시트**(메뉴 위로 올라오는 판)로 띄운다.
 * 넓은 화면의 오른쪽 요약 카드(block)는 그 자리에서 펼쳐도 가려지지 않아 지금처럼 인라인으로 둔다.
 */
import { useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { track } from "@/lib/track";
import { calendarEvent, googleCalendarUrl, icsContent, icsFileName } from "@/lib/calendar";

export default function AddToCalendar({
  title,
  end,
  url,
  summary,
  agency,
  block,
}: {
  title: string;
  end?: string | null;
  url: string;
  summary?: string | null;
  agency?: string | null;
  /** true 면 폭을 꽉 채운다 (오른쪽 요약 카드) */
  block?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ev = calendarEvent({ title, end, url, summary, agency });

  // 시트는 Esc 로도 닫는다 (키보드로 들어온 사람)
  useEffect(() => {
    if (!open || block) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, block]);

  if (!ev) return null;

  function download() {
    const blob = new Blob([icsContent(ev!)], { type: "text/calendar;charset=utf-8" });
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = icsFileName(title);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
    track("calendar_save", { method: "ics" });
    setOpen(false);
  }

  const ical = googleCalendarUrl(ev);
  const note = `${ev.date.slice(5, 7)}월 ${ev.date.slice(8, 10)}일 마감으로 하루 종일 일정이 잡혀요. .ics 파일은 3일 전·1일 전에 알림까지 울려요.`;

  /** 인라인 펼침(넓은 화면 오른쪽 카드)과 하단 시트가 같은 버튼을 쓴다 */
  const choices = (full: boolean) => (
    <>
      <div className={full ? "grid gap-2" : "flex flex-wrap gap-2"}>
        <Button
          label={full ? "구글 캘린더에 추가" : "구글 캘린더"}
          size="lg"
          width={full ? "100%" : undefined}
          variant={full ? "primary" : undefined}
          href={ical}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            track("calendar_save", { method: "google" });
            setOpen(false);
          }}
        />
        <Button
          label={full ? "애플 캘린더(.ics) 파일 저장" : "애플 캘린더"}
          size="lg"
          width={full ? "100%" : undefined}
          onClick={download}
        />
      </div>
      <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--text-subtle)]">{note}</p>
    </>
  );

  return (
    <div className={block ? "w-full" : "inline-block"}>
      <Button
        label={open ? "내 캘린더에 저장 ▲" : "내 캘린더에 저장"}
        size="lg"
        width={block ? "100%" : undefined}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        icon={
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="5" width="18" height="16" rx="2" />
            <path d="M8 3v4M16 3v4M3 11h18" />
          </svg>
        }
      />

      {/* 넓은 화면(오른쪽 카드) — 버튼 아래 그 자리에서 펼친다 */}
      {open && block && (
        <div className="mt-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3" role="group" aria-label="캘린더에 저장">
          {choices(false)}
        </div>
      )}

      {/* 휴대폰 — 하단 고정 메뉴 위로 올라오는 시트. 바깥을 누르거나 Esc 로 닫는다 */}
      {open && !block && (
        <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label="내 캘린더에 저장">
          <button type="button" className="absolute inset-0 bg-black/40" aria-label="캘린더 저장 창 닫기" onClick={() => setOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-[var(--border)] bg-[var(--bg)] p-4 pb-[calc(16px+env(safe-area-inset-bottom))] shadow-[0_-8px_28px_rgba(16,24,40,0.18)]">
            <p className="text-[15px] font-bold text-[var(--text)]">내 캘린더에 저장</p>
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-[var(--text-subtle)]">마감일을 하루 종일 일정으로 넣어 드려요.</p>
            <div className="mt-3">{choices(true)}</div>
            <Button label="닫기" size="lg" width="100%" className="mt-3" onClick={() => setOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
