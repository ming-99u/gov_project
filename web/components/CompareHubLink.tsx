/**
 * 개별 글 하단의 '지역별 비교' 링크 — 같은 제도를 지역마다 비교하는 허브로 보낸다.
 *
 * 2026-12-04: 참전유공자 사망위로금·장학금·출산축하금은 지역마다 같은 제도가 따로 올라온다.
 * 글마다 링크를 손으로 넣지 않고 제목(과 지역)으로 자동 판정한다 — 수집이 늘어도 규칙 하나로 붙는다.
 * 서버에서 문자열만 보므로 정적 캐시(배포 때 그린 HTML)에 그대로 들어간다.
 */
import Link from "next/link";
import { regionalHubFor } from "@/lib/compare-hubs";

export default function CompareHubLink({ title, color }: { title: string; color?: string }) {
  const hub = regionalHubFor(title);
  if (!hub) return null;
  return (
    <Link
      href={`/compare/regional/${hub.slug}`}
      className="group flex items-center justify-between gap-3 rounded-[var(--r-lg)] border p-4 transition-colors hover:border-[var(--border-strong)]"
      style={{ borderColor: `${color ?? hub.color}40`, backgroundColor: `${color ?? hub.color}0d` }}
    >
      <span className="min-w-0">
        <span className="block text-[13px] font-semibold" style={{ color: color ?? hub.color }}>
          지역별 비교
        </span>
        <span className="mt-0.5 block text-[14.5px] font-semibold leading-snug text-[var(--text)]">
          {hub.title} — 다른 지역은 얼마인지 보기
        </span>
        <span className="mt-0.5 block text-[13px] leading-relaxed text-[var(--text-subtle)]">{hub.short}</span>
      </span>
      <span aria-hidden="true" className="shrink-0 text-[var(--text-subtle)] transition-transform group-hover:translate-x-0.5" style={{ color: color ?? hub.color }}>
        →
      </span>
    </Link>
  );
}
