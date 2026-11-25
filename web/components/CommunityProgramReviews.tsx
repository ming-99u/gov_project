"use client";

/**
 * 지원사업 상세의 "실제 후기·꿀팁 & 질문" 칸.
 *
 * 규칙 (lib/community-rules.ts · lib/community.ts 와 같은 규칙)
 *  - 비로그인: **최신 2건만 전문**. 3번째부터는 제목만 두고 본문은 블러 자리표시 + 로그인 안내.
 *    잠근 글의 본문·꿀팁은 서버가 아예 내보내지 않는다(HTML·API 에도 없다).
 *  - 로그인 회원: 전체 열람 + 작성 + 내 글 수정/삭제.
 *
 * 상세 페이지는 5분 캐시(ISR)라 회원별 화면을 서버에서 그릴 수 없다. 그래서 처음 그림(초기 HTML)은
 * 서버가 만든 비로그인 판을 쓰고, 로그인 상태·새 글은 이 컴포넌트가 API 로 다시 받아 덮는다.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import CommunityComposer from "./CommunityComposer";
import CommunityPostCard from "./CommunityPostCard";
import { PREVIEW_LIMIT, CATEGORY_LABEL, shortDate } from "@/lib/community-rules";
import type { CommunityPost, PostList } from "@/lib/community-types";

interface Props {
  programId: string;
  programName: string;
  /**
   * 서버가 미리 그려 준 판(비로그인). 2026-11-25 부터 상세 페이지는 이 값을 넘기지 않는다 —
   * 서버 렌더에서 글 목록 조회까지 하면 ISR 재생성 CPU 가 커지기 때문에, 이 칸은 브라우저가 받아 그린다.
   * 없으면 글을 받아 오는 동안 자리만 잡아 둔다(빈 목록 문구가 깜박이지 않게).
   */
  initial?: PostList;
}

export default function CommunityProgramReviews({ programId, programName, initial }: Props) {
  const { status } = useSession();
  const pathname = usePathname();
  const [data, setData] = useState<PostList | null>(initial ?? null);
  const [writing, setWriting] = useState(false);
  const [editing, setEditing] = useState<CommunityPost | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loggedIn = status === "authenticated";
  const loginHref = `/auth/login?callbackUrl=${encodeURIComponent(`${pathname}#community`)}`;

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/community/posts?program_id=${encodeURIComponent(programId)}`, { cache: "no-store" });
      if (!res.ok) return;
      setData((await res.json()) as PostList);
    } catch {
      /* 화면은 서버가 그린 초기값을 그대로 둔다 */
    }
  }, [programId]);

  useEffect(() => {
    if (status === "loading") return;
    void load();
  }, [status, load]);

  async function remove(post: CommunityPost) {
    if (!window.confirm("이 글을 지울까요? 달린 댓글도 함께 지워져요.")) return;
    const res = await fetch(`/api/community/posts/${post.id}`, { method: "DELETE" });
    if (!res.ok) {
      setNotice("글을 지우지 못했어요. 잠시 뒤 다시 시도해 주세요.");
      return;
    }
    setNotice("글을 지웠어요.");
    await load();
  }

  // 아직 글을 받아 오는 중 — 이 칸의 제목과 같은 모양으로 자리만 잡아 둔다
  if (!data) {
    return (
      <section id="community" aria-labelledby="community-heading" className="scroll-mt-20 rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-6">
        <h2 id="community-heading" className="text-base font-semibold text-[var(--text)]">실제 후기·꿀팁 &amp; 질문</h2>
        <p className="mt-3 text-[13.5px] text-[var(--text-subtle)]">후기를 불러오고 있어요…</p>
      </section>
    );
  }

  const openItems = data.items.filter((p) => !p.locked);
  const locked = data.items.filter((p) => p.locked);
  const total = Math.max(data.total, data.items.length);

  return (
    <section id="community" aria-labelledby="community-heading" className="scroll-mt-20 rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="community-heading" className="text-base font-semibold text-[var(--text)]">
            실제 후기·꿀팁 &amp; 질문
            {total > 0 && <span className="ml-1.5 text-[var(--accent-dark)]">{total}</span>}
          </h2>
          <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
            이 사업을 직접 신청해 본 회원이 남긴 결과·소요기간·막혔던 점이에요.
            {!loggedIn && total > PREVIEW_LIMIT && ` 최신 ${PREVIEW_LIMIT}건은 누구나 볼 수 있어요.`}
          </p>
        </div>
        {loggedIn ? (
          <button
            type="button"
            onClick={() => { setEditing(null); setWriting((v) => !v); }}
            className="rounded-xl border border-[var(--accent-border)] bg-white px-3.5 py-2 text-[13.5px] font-semibold text-[var(--accent-dark)]"
          >
            {writing ? "닫기" : "후기 쓰기"}
          </button>
        ) : (
          <Link href={loginHref} className="rounded-xl border border-[var(--accent-border)] bg-white px-3.5 py-2 text-[13.5px] font-semibold text-[var(--accent-dark)]">
            로그인하고 쓰기
          </Link>
        )}
      </div>

      {notice && <p role="status" className="mt-3 rounded-xl bg-white px-3 py-2 text-[13px] text-[var(--text-muted)]">{notice}</p>}

      {writing && loggedIn && (
        <div className="mt-4">
          <CommunityComposer
            key={editing?.id ?? "new"}
            programId={programId}
            programName={programName}
            editing={editing}
            onSaved={async () => { setWriting(false); setEditing(null); setNotice(editing ? "글을 고쳤어요." : "후기를 남겼어요. 고마워요!"); await load(); }}
            onCancel={() => { setWriting(false); setEditing(null); }}
          />
        </div>
      )}

      {openItems.length > 0 && (
        <ul className="mt-4 space-y-2.5">
          {openItems.map((post) => (
            <li key={post.id}>
              <CommunityPostCard
                post={post}
                onEdit={loggedIn ? (p) => { setEditing(p); setWriting(true); } : undefined}
                onDelete={loggedIn ? remove : undefined}
              />
            </li>
          ))}
        </ul>
      )}

      {/* 3번째부터 — 본문 없이 자리만. 서버가 본문을 보내지 않으므로 블러 뒤에 실제 글이 있지 않다 */}
      {locked.length > 0 && (
        <div className="relative mt-2.5">
          <ul className="space-y-2.5" aria-hidden="true">
            {locked.slice(0, 3).map((post) => (
              <li key={post.id} className="rounded-xl border border-[var(--border)] bg-white px-4 py-3.5">
                <div className="flex items-center gap-2">
                  <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--text-subtle)]">
                    {CATEGORY_LABEL[post.category]}
                  </span>
                  <span className="text-[11.5px] text-[var(--text-subtle)]">{post.author} · {shortDate(post.createdAt)}</span>
                </div>
                <div className="mt-2 space-y-1.5 blur-[5px] select-none">
                  <div className="h-3.5 w-11/12 rounded bg-[var(--border-strong)]/50" />
                  <div className="h-3 w-full rounded bg-[var(--border)]" />
                  <div className="h-3 w-8/12 rounded bg-[var(--border)]" />
                </div>
                <p className="mt-2 text-[12px] text-[var(--text-subtle)]">🔒 로그인한 회원에게 보여요</p>
              </li>
            ))}
          </ul>
          <div className="mt-3 rounded-xl border border-[var(--accent-border)] bg-white p-4 text-center">
            <p className="text-[13.5px] text-[var(--text-muted)]">
              실전 꿀팁 <strong className="text-[var(--text)]">{Math.max(data.lockedCount, locked.length)}개</strong>가 더 있어요.
            </p>
            <Link href={loginHref} className="btn btn-primary mt-2.5 inline-flex">
              로그인하고 실전 꿀팁 {Math.max(data.lockedCount, locked.length)}개 더 보기
            </Link>
            <p className="mt-2 text-[12px] text-[var(--text-subtle)]">
              무료 회원이면 전체 후기와 댓글이 열려요. <Link href={`/auth/signup?callbackUrl=${encodeURIComponent(`${pathname}#community`)}`} className="underline underline-offset-2">회원가입</Link>
            </p>
          </div>
        </div>
      )}

      {!data.ready ? (
        <p className="mt-4 rounded-xl border border-dashed border-[var(--border-strong)] bg-white px-4 py-6 text-center text-[13.5px] text-[var(--text-subtle)]">
          회원 후기 게시판을 준비하고 있어요. 곧 이 자리에서 실제 후기를 볼 수 있어요.
        </p>
      ) : openItems.length === 0 && locked.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-[var(--border-strong)] bg-white px-4 py-6 text-center">
          <p className="text-[14px] font-semibold text-[var(--text)]">아직 등록된 후기가 없어요</p>
          <p className="mt-1 text-[13px] text-[var(--text-muted)]">첫 후기를 남기면 다음 사람에게 가장 큰 도움이 돼요.</p>
          {loggedIn ? (
            <button type="button" onClick={() => setWriting(true)} className="btn btn-secondary mt-3 inline-flex">
              첫 후기 남기기
            </button>
          ) : (
            <Link href={loginHref} className="btn btn-secondary mt-3 inline-flex">로그인하고 첫 후기 남기기</Link>
          )}
        </div>
      ) : null}
    </section>
  );
}
