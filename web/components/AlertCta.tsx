/**
 * 공개 페이지의 알림 가입 안내 — 다시 찾아올 이유를 만든다.
 * 맞춤 조건(/me)을 저장하면 새 지원·마감 임박 알림을 받을 수 있다.
 */
import Link from "next/link";
import TrackedLink from "./TrackedLink";

export default function AlertCta({ topic, hideLatest }: { topic: string; hideLatest?: boolean }) {
  return (
    <aside className="rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-5" aria-label="알림 받기">
      <p className="text-[15px] font-semibold text-[var(--text)]">{topic} 새 지원이 올라오면 알려 드릴까요?</p>
      <p className="mt-1 text-[14px] leading-relaxed text-[var(--text-muted)]">
        내 지역과 조건을 저장해 두면, 맞는 새 공고와 찜한 지원의 마감 7일 전·하루 전에 이메일이나 브라우저 알림으로 알려 드려요.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <TrackedLink internal href="/me" event="alert_cta_click" params={{ topic }} className="btn btn-primary text-[14px]">
          내 조건 저장하고 알림 받기 →
        </TrackedLink>
        {!hideLatest && (
          <Link href="/latest" className="btn btn-secondary text-[14px]">
            이번 주 새 지원 보기
          </Link>
        )}
      </div>
    </aside>
  );
}
