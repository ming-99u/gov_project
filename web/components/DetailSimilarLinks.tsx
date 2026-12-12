/**
 * 상세 페이지 하단 — 같은 분야의 다른 지원사업 **제목 링크 줄** (서버 렌더).
 *
 * 2026-12-12 점검: 복지모아 상세만 초기 HTML 에 `/post/...` 내부 링크가 0개였다. 같은 지역·추천 카드는
 * Workers CPU(무료 10ms) 부담 때문에 2026-11-25 부터 브라우저가 /api/post/related 로 받아 그리는데
 * (DetailRelated.tsx), 그래서 크롤러와 JS 없는 방문자는 상세에서 다른 상세로 이어지지 못했다.
 * 카드는 그대로 두고, **한 번의 가벼운 조회로 얻은 제목 몇 개**를 서버 HTML 에 링크로 남긴다.
 *
 * 목록이 아니라 한 줄짜리 '바로가기' 로 두는 이유: 카드 칸(같은 지역·추천)과 같은 사업이 겹쳐
 * 같은 자리가 두 번 나오는 것처럼 보이지 않게, 화면에서는 작은 색인 줄로만 읽히게 한다.
 */
import Link from "next/link";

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
  /** 화면 문구에 쓸 분야 이름 (예: "청년") */
  categoryLabel: string;
}

export default function DetailSimilarLinks({ items, categoryLabel }: Props) {
  if (!items.length) return null;
  return (
    <nav className="mt-4 text-[13px] leading-relaxed text-[var(--text-subtle)]" aria-label={`${categoryLabel} 분야 다른 지원사업`}>
      <span className="font-semibold text-[var(--text-muted)]">{categoryLabel} 분야 다른 지원</span>
      {items.map((it) => (
        <span key={it.slug}>
          <span aria-hidden="true"> · </span>
          <Link
            href={`/post/${encodeURIComponent(it.slug)}`}
            className="text-[var(--accent-dark)] underline underline-offset-2 hover:text-[var(--text)]"
          >
            {it.name}
          </Link>
        </span>
      ))}
    </nav>
  );
}
