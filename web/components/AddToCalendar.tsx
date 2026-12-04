"use client";

/**
 * '내 캘린더에 마감일 저장' — 구글 캘린더에 바로 넣거나 애플 캘린더용 .ics 파일로 내려받는다.
 *
 * 서버에서 아무것도 만들지 않는다(정적 캐시 유지). 마감일이 없거나 형식이 이상하면 스스로 그리지 않는다.
 * 알림(3일 전·1일 전)은 .ics 에만 들어간다 — 구글 캘린더 주소에는 알림 파라미터가 없어서,
 * 구글 캘린더로 넣은 뒤에는 알림을 직접 정해야 한다는 것을 버튼 아래에 적는다.
 */
import { useState } from "react";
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
  }

  const ical = googleCalendarUrl(ev);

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
      {open && (
        <div className="mt-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3" role="group" aria-label="캘린더에 저장">
          <div className="flex flex-wrap gap-2">
            <Button
              label="구글 캘린더"
              size="lg"
              href={ical}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => track("calendar_save", { method: "google" })}
            />
            <Button label="애플 캘린더" size="lg" onClick={download} />
          </div>
          <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--text-subtle)]">
            {ev.date.slice(5, 7)}월 {ev.date.slice(8, 10)}일 마감으로 하루 종일 일정이 잡혀요. .ics 파일은 3일 전·1일 전에 알림까지 울려요.
          </p>
        </div>
      )}
    </div>
  );
}
