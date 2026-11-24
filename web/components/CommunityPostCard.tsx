"use client";

/**
 * 게시판 글 한 장 — 지원사업 상세의 후기 칸과 /community 목록이 같이 쓴다.
 * 본문이 잘린 글(비로그인 목록의 2줄 미리보기)은 "전문은 로그인" 안내와 함께 상세로 보낸다.
 */
import Link from "next/link";
import { CATEGORY_LABEL, shortDate } from "@/lib/community-rules";
import type { CommunityPost } from "@/lib/community-types";

interface Props {
  post: CommunityPost;
  /** 상세 주소 — 있으면 제목이 링크가 된다 */
  href?: string;
  /** 목록에서 본문을 몇 줄까지만 (상세 페이지는 제한 없음) */
  clamp?: number;
  onEdit?: (post: CommunityPost) => void;
  onDelete?: (post: CommunityPost) => void;
}

const CATEGORY_TONE: Record<string, string> = {
  review: "bg-[var(--accent-soft)] text-[var(--accent-dark)] border-[var(--accent-border)]",
  question: "bg-[#fff8ec] text-[#9a6b1f] border-[#f0e0c4]",
  suggestion: "bg-[#f4f0ff] text-[#6b58a6] border-[#e2daf7]",
};

export default function CommunityPostCard({ post, href, clamp, onEdit, onDelete }: Props) {
  const tips = [
    post.tips.outcome && { label: "결과", value: post.tips.outcome },
    post.tips.duration && { label: "기간", value: post.tips.duration },
    post.tips.docs && { label: "막혔던 것", value: post.tips.docs },
  ].filter(Boolean) as { label: string; value: string }[];

  return (
    <article className="rounded-xl border border-[var(--border)] bg-white px-4 py-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full border px-2 py-0.5 text-[11.5px] font-semibold ${CATEGORY_TONE[post.category] ?? CATEGORY_TONE.review}`}>
          {CATEGORY_LABEL[post.category]}
        </span>
        {post.programName && !post.programSlug && (
          <span className="text-[11.5px] text-[var(--text-subtle)] line-clamp-1">{post.programName}</span>
        )}
        <span className="ml-auto text-[11.5px] text-[var(--text-subtle)]">
          {post.author} · {shortDate(post.createdAt)}
          {post.commentCount > 0 && ` · 댓글 ${post.commentCount}`}
        </span>
      </div>

      <h4 className="mt-1.5 text-[15px] font-semibold leading-snug text-[var(--text)]">
        {href ? (
          <Link href={href} className="hover:text-[var(--accent-dark)]">{post.title}</Link>
        ) : (
          post.title
        )}
      </h4>

      {tips.length > 0 && (
        <dl className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[12.5px]">
          {tips.map((t) => (
            <div key={t.label} className="flex items-baseline gap-1">
              <dt className="text-[var(--text-subtle)]">{t.label}</dt>
              <dd className="font-semibold text-[var(--text)]">{t.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {post.body ? (
        <p
          className="mt-2 whitespace-pre-line text-[14px] leading-relaxed text-[var(--text-muted)]"
          style={clamp ? { display: "-webkit-box", WebkitLineClamp: clamp, WebkitBoxOrient: "vertical", overflow: "hidden" } : undefined}
        >
          {post.body}
        </p>
      ) : null}

      {href && clamp && post.body && (
        <Link href={href} className="mt-1.5 inline-block py-1 text-[12.5px] font-medium text-[var(--accent-dark)]">
          전체 보기{post.commentCount > 0 ? ` · 댓글 ${post.commentCount}개` : ""} →
        </Link>
      )}

      {/* 파이프라인이 채운 글 — 회원이 쓴 글로 오해하지 않게 출처를 밝힌다 */}
      {post.sourceType === "web_summary" && (
        <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--text-subtle)]">
          블로그·커뮤니티에 올라온 후기를 핵심만 요약한 글이에요. 원문을 그대로 옴기지 않았습니다.
        </p>
      )}

      {post.mine && (onEdit || onDelete) && (
        <div className="mt-2 flex gap-3 text-[12.5px] text-[var(--text-subtle)]">
          {onEdit && <button type="button" onClick={() => onEdit(post)} className="py-1 underline-offset-2 hover:underline">수정</button>}
          {onDelete && <button type="button" onClick={() => onDelete(post)} className="py-1 underline-offset-2 hover:underline">삭제</button>}
        </div>
      )}
    </article>
  );
}
