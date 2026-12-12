/**
 * 상세 페이지 하단 — 같은 분야의 다른 지원사업 **제목 링크 목록** (서버 렌더).
 *
 * 2026-12-12 점검: 복지모아 상세만 초기 HTML 에 `/post/...` 내부 링크가 0개였다. 같은 지역·추천 카드는
 * Workers CPU(무료 10ms) 부담 때문에 2026-11-25 부터 브라우저가 /api/post/related 로 받아 그리는데
 * (DetailRelated.tsx), 그래서 크롤러와 JS 가 도는 전 방문자 모두 상세에서 다른 상세로 이어지지 못했다.
 * 카드는 그대로 두고, **한 번의 가벼운 조회로 얻은 제목 몇 줄**만 서버 HTML 에 그린다 — 광고 노출·체류·
 * 내부 링크(크롤)가 JS 와 무관해진다.
 *
 * 카드가 아니라 목록인 이유: 카드(ProgramCard)는 후기 수 조회까지 붙어 무겁고, 이미 아래 카드 칸과
 * 같은 사업이 겹쳐 보인다. 여기서는 "이 분야 다른 공고로 가는 길"만 짧게 놓는다.
 */
import { Heading } from "@astryxdesign/core/Heading";
import Link from "next/link";
import { deadlineDisplay } from "@/lib/deadline";

export interface SimilarLink {
  slug: string;
  name: string;
  region: string | null;
  district: string | null;
  deadline: string | null;
  application_end: string | null;
}

interface Props {
  items: SimilarLink[];
  /** 화면 제목에 쓸 분야 이름 (예: "청년") */
  categoryLabel: string;
  color: string;
}

export default function DetailSimilarLinks({ items, categoryLabel, color }: Props) {
  if (!items.length) return null;
  return (
    <section className="mt-8" aria-labelledby="same-category-programs">
      <Heading level={2} id="same-category-programs" className="mb-3">
        <span className="mr-2 w-1 h-4 rounded-full inline-block align-middle" style={{ backgroundColor: color }} />
        {categoryLabel} 분야 다른 지원사업
      </Heading>
      <p className="mb-2 text-[13px] text-[var(--text-subtle)]">같은 분야에서 지금 신청할 수 있는 다른 지원이에요.</p>
      <ul className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
        {items.map((it) => {
          const dl = deadlineDisplay(it.deadline, it.application_end);
          const where = [it.region, it.district].filter((v) => v && v !== "전국").join(" ") || "전국";
          return (
            <li key={it.slug} className="flex items-baseline justify-between gap-3 py-2.5">
              <Link
                href={`/post/${encodeURIComponent(it.slug)}`}
                className="min-w-0 text-[14.5px] font-semibold leading-snug text-[var(--text)] underline-offset-2 hover:underline"
              >
                {it.name}
              </Link>
              <span className="shrink-0 text-[12.5px] text-[var(--text-subtle)]">
                {where}
                {dl.days !== null && dl.days >= 0 && dl.days <= 7 ? ` · ${dl.dday}` : ""}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
