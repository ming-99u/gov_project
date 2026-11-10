/**
 * 직접 신청해 본 사람들 이야기 — 블로그 후기를 우리 말로 요약한 경험 정보.
 *
 * 공식 사실(금액·자격)과 섞이지 않게 게시물 아래쪽 별도 섹션에 두고, 개인 경험이라는 점을 분명히 적는다.
 * 외부 링크는 새 탭 + nofollow ugc (평판을 넘겨주지 않고, 사용자 생성 콘텐츠임을 표시).
 */
import type { ProgramReview } from "@/lib/program-guide";
import { josa } from "@/lib/seo";

/** 작성 연월이 이보다 오래된 후기는 보여 주지 않는다 (제도가 바뀌었을 수 있다 — 규칙 9항 '최근 2년') */
const MAX_AGE_MONTHS = 24;

function recent(date: string, now = new Date()): boolean {
  const [y, m] = date.split("-").map(Number);
  if (!y || !m) return false;
  const months = (now.getFullYear() - y) * 12 + (now.getMonth() + 1 - m);
  return months <= MAX_AGE_MONTHS;
}

/** 글 위쪽(휴대폰)·오른쪽 카드(넓은 화면)에 두는 후기 미리보기 — 누르면 아래 후기 섹션으로 간다 */
export function ReviewTeaser({ reviews: all }: { reviews: ProgramReview[] }) {
  const reviews = all.filter((r) => recent(r.date));
  if (!reviews.length) return null;
  return (
    <a href="#reviews" className="block rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 hover:border-[var(--border-strong)]">
      <p className="text-[13px] font-semibold text-[var(--text)]">
        직접 신청해 본 사람들 이야기 <span className="text-[var(--accent-dark)]">{reviews.length}건</span>
      </p>
      <p className="mt-1 line-clamp-3 text-[13px] leading-relaxed text-[var(--text-muted)]">{reviews[0].summary}</p>
      <p className="mt-2 text-xs font-medium text-[var(--accent-dark)]">후기 모두 보기 ↓</p>
    </a>
  );
}

export default function ProgramReviews({ reviews: all, name }: { reviews: ProgramReview[]; name: string }) {
  const reviews = all.filter((r) => recent(r.date));
  if (!reviews.length) return null;
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-6" aria-labelledby="reviews">
      <h2 id="reviews" className="text-base font-semibold text-[var(--text)]">직접 신청해 본 사람들 이야기</h2>
      <p className="mt-1 text-[13px] text-[var(--text-muted)]">{josa(name, "을", "를")} 신청해 본 분들의 후기에서 걸린 기간, 준비 팁, 막혔던 점을 요약했어요.</p>
      <ul className="mt-4 space-y-3">
        {reviews.map((r) => (
          <li key={r.url} className="rounded-xl border border-[var(--border)] bg-white px-4 py-3.5">
            <p className="text-sm leading-relaxed text-[var(--text)]">{r.summary}</p>
            <p className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-[var(--text-subtle)]">
              <span>{r.site}</span>
              <span aria-hidden="true">·</span>
              <span>{r.date.replace("-", ".")}</span>
              <span aria-hidden="true">·</span>
              <a href={r.url} target="_blank" rel="nofollow ugc noopener noreferrer" className="text-[var(--accent-dark)] underline underline-offset-2">
                {r.title ? `원문: ${r.title}` : "원문 후기 보기"} ↗
              </a>
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[12px] leading-relaxed text-[var(--text-subtle)]">
        개인 경험이라 지역·시기·상황에 따라 다를 수 있어요. 금액과 자격은 위의 공식 정보를 따르고, 링크한 글의 내용은 작성자에게 책임이 있어요.
      </p>
    </section>
  );
}
