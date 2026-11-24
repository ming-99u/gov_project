"use client";

/**
 * 게시판 글 상세(/community/[id]) — 본문 + 댓글·답글.
 *
 * 비로그인: 본문 앞 2줄까지만. 그 뒤는 블러 자리표시 + 로그인 안내(본문 전체·댓글은 서버가 보내지 않는다).
 * 로그인: 본문 전체, 댓글·답글 읽기/쓰기, 내 글 수정·삭제.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import CommunityComposer from "./CommunityComposer";
import { maskAuthor, shortDate, CATEGORY_LABEL, LIMITS } from "@/lib/community-rules";
import type { CommunityComment, CommunityPost } from "@/lib/community-types";

interface Props {
  post: CommunityPost;
  comments: CommunityComment[];
}

export default function CommunityPostView({ post: initialPost, comments: initialComments }: Props) {
  const { status, data: session } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const [post, setPost] = useState<CommunityPost>(initialPost);
  const [comments, setComments] = useState<CommunityComment[]>(initialComments);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loggedIn = status === "authenticated";
  const isAdmin = (session?.user as { isAdmin?: boolean } | undefined)?.isAdmin === true;
  const loginHref = `/auth/login?callbackUrl=${encodeURIComponent(pathname)}`;
  const me = maskAuthor(session?.user?.name);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/community/posts/${initialPost.id}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { post: CommunityPost; comments: CommunityComment[] };
      setPost(data.post);
      setComments(data.comments ?? []);
    } catch {
      /* 초기값 유지 */
    }
  }, [initialPost.id]);

  useEffect(() => {
    if (status === "loading") return;
    void load();
  }, [status, load]);

  async function addComment(parentId: string | null) {
    const text = (parentId ? replyDraft : draft).trim();
    if (text.length < 2) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/community/posts/${post.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: text, parentId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error ?? "댓글을 남기지 못했어요");
        return;
      }
      setComments(data.comments ?? []);
      if (parentId) { setReplyDraft(""); setReplyTo(null); } else setDraft("");
    } catch {
      setError("댓글을 남기지 못했어요. 연결을 확인해 주세요");
    } finally {
      setBusy(false);
    }
  }

  async function removeComment(commentId: string) {
    if (!window.confirm("이 댓글을 지울까요?")) return;
    const res = await fetch(`/api/community/posts/${post.id}/comments?commentId=${commentId}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setError(data?.error ?? "댓글을 지우지 못했어요");
    setComments(data.comments ?? []);
  }

  async function hidePost() {
    if (!window.confirm("이 글을 목록·상세에서 가릴까요? (삭제하지 않고 숨깁니다)")) return;
    const res = await fetch(`/api/community/posts/${post.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hidden: true }),
    });
    if (!res.ok) return setError("숨김 처리하지 못했어요");
    router.push("/community");
  }

  async function removePost() {
    if (!window.confirm("이 글을 지울까요? 달린 댓글도 함께 지워져요.")) return;
    const res = await fetch(`/api/community/posts/${post.id}`, { method: "DELETE" });
    if (!res.ok) return setError("글을 지우지 못했어요");
    router.push("/community");
  }

  const tips = [
    post.tips.outcome && { label: "결과", value: post.tips.outcome },
    post.tips.duration && { label: "소요기간", value: post.tips.duration },
    post.tips.docs && { label: "막혔던 것", value: post.tips.docs },
  ].filter(Boolean) as { label: string; value: string }[];

  const commentTotal = comments.reduce((n, c) => n + 1 + c.replies.length, 0);

  return (
    <div className="space-y-4">
      <nav aria-label="경로" className="text-[13.5px] text-[var(--text-subtle)]">
        <Link href="/community" className="hover:text-[var(--text)]">회원 후기·질문</Link>
        <span className="mx-1.5">›</span>
        <span>{CATEGORY_LABEL[post.category]}</span>
      </nav>

      <article className="rounded-2xl border border-[var(--border)] bg-white p-5 sm:p-6 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1 text-[12px] font-semibold text-[var(--accent-dark)]">
            {CATEGORY_LABEL[post.category]}
          </span>
          {post.programSlug ? (
            <Link href={`/post/${encodeURIComponent(post.programSlug)}`} className="text-[12px] text-[var(--text-subtle)] underline-offset-2 hover:underline">
              {post.programName ?? "지원사업"} ↗
            </Link>
          ) : post.programName ? (
            <span className="text-[12px] text-[var(--text-subtle)]">{post.programName}</span>
          ) : null}
          <span className="ml-auto text-[12px] text-[var(--text-subtle)]">{post.author} · {shortDate(post.createdAt)}</span>
        </div>

        <h1 className="mt-2 text-xl font-bold leading-snug text-[var(--text)]" style={{ letterSpacing: "-0.02em" }}>{post.title}</h1>

        {tips.length > 0 && (
          <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 rounded-xl bg-[var(--surface-subtle)] px-3.5 py-2.5 text-[13px]">
            {tips.map((t) => (
              <div key={t.label} className="flex items-baseline gap-1.5">
                <dt className="text-[var(--text-subtle)]">{t.label}</dt>
                <dd className="font-semibold text-[var(--text)]">{t.value}</dd>
              </div>
            ))}
          </dl>
        )}

        {post.locked ? (
          <div className="mt-4">
            <p className="whitespace-pre-line text-[15px] leading-relaxed text-[var(--text)]">{post.excerpt || post.body}</p>
            <div className="relative mt-3 overflow-hidden rounded-xl border border-[var(--border)]">
              <div className="space-y-2 p-4 blur-[5px] select-none" aria-hidden="true">
                <div className="h-3.5 w-11/12 rounded bg-[var(--border-strong)]/50" />
                <div className="h-3.5 w-full rounded bg-[var(--border)]" />
                <div className="h-3.5 w-9/12 rounded bg-[var(--border)]" />
                <div className="h-3.5 w-10/12 rounded bg-[var(--border)]" />
              </div>
            </div>
            <div className="mt-3 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4 text-center">
              <p className="text-[13.5px] text-[var(--text-muted)]">본문 전체는 로그인한 회원에게 열려요.</p>
              <Link href={loginHref} className="btn btn-primary mt-2.5 inline-flex">로그인하고 전체 보기</Link>
            </div>
          </div>
        ) : (
          <p className="mt-4 whitespace-pre-line text-[15px] leading-relaxed text-[var(--text)]">{post.body}</p>
        )}

        {/* 파이프라인이 채운 요약 글 — 회원이 쓴 글로 오해하지 않게 출처를 밝힌다 */}
        {post.sourceType === "web_summary" && (
          <p className="mt-3 rounded-xl bg-[var(--surface-subtle)] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-[var(--text-subtle)]">
            블로그·커뮤니티에 올라온 후기를 핵심만 요약한 글이에요. 원문을 그대로 옴기지 않았습니다.
          </p>
        )}

        {loggedIn && (post.mine || isAdmin) && (
          <div className="mt-4 flex gap-3 border-t border-[var(--border)] pt-3 text-[13px] text-[var(--text-subtle)]">
            {post.mine && (
              <>
                <button type="button" onClick={() => setEditing((v) => !v)} className="py-1 underline-offset-2 hover:underline">
                  {editing ? "수정 닫기" : "수정"}
                </button>
                <button type="button" onClick={removePost} className="py-1 underline-offset-2 hover:underline">삭제</button>
              </>
            )}
            {/* 운영자 — 지우지 않고 목록·상세에서 가린다(025 is_hidden) */}
            {isAdmin && (
              <button type="button" onClick={hidePost} className="ml-auto py-1 underline-offset-2 hover:underline">
                운영자: 이 글 가리기
              </button>
            )}
          </div>
        )}
      </article>

      {editing && (
        <CommunityComposer
          programId={post.programId}
          programName={post.programName}
          editing={post}
          onSaved={async () => { setEditing(false); await load(); }}
          onCancel={() => setEditing(false)}
        />
      )}

      {error && <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-3 py-2 text-[13px] text-[var(--danger)]">{error}</p>}

      {/* 댓글 — 로그인 회원 전용. 비로그인에게는 개수 안내와 로그인 버튼만 */}
      <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-xs" aria-labelledby="comments-heading">
        <h2 id="comments-heading" className="text-[15px] font-semibold text-[var(--text)]">
          댓글·답글 <span className="text-[var(--accent-dark)]">{commentTotal || post.commentCount || ""}</span>
        </h2>

        {!loggedIn ? (
          <div className="mt-3 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)] px-4 py-6 text-center">
            <p className="text-[13.5px] text-[var(--text-muted)]">댓글은 로그인한 회원에게만 보여요.</p>
            <Link href={loginHref} className="btn btn-secondary mt-2.5 inline-flex">로그인하고 댓글 보기</Link>
          </div>
        ) : (
          <>
            <ul className="mt-3 space-y-3">
              {comments.map((c) => (
                <li key={c.id}>
                  <div className="rounded-xl border border-[var(--border)] px-3.5 py-3">
                    <div className="flex items-center gap-2 text-[12px] text-[var(--text-subtle)]">
                      <span className="font-semibold text-[var(--text)]">{c.author}</span>
                      <span>{shortDate(c.createdAt)}</span>
                      {c.mine && (
                        <button type="button" onClick={() => removeComment(c.id)} className="ml-auto py-1 underline-offset-2 hover:underline">삭제</button>
                      )}
                    </div>
                    <p className="mt-1 whitespace-pre-line text-[14px] leading-relaxed text-[var(--text)]">{c.body}</p>
                    <button
                      type="button"
                      onClick={() => { setReplyTo(replyTo === c.id ? null : c.id); setReplyDraft(""); }}
                      className="mt-1 py-1 text-[12px] text-[var(--text-subtle)] underline-offset-2 hover:underline"
                    >
                      답글
                    </button>
                    {replyTo === c.id && (
                      <div className="mt-2 flex gap-2">
                        <input
                          className="flex-1 rounded-xl border border-[var(--border)] px-3 py-2 text-[14px]"
                          value={replyDraft}
                          maxLength={LIMITS.comment}
                          onChange={(e) => setReplyDraft(e.target.value)}
                          placeholder={`${me} 님의 답글`}
                          aria-label="답글"
                        />
                        <button type="button" disabled={busy} onClick={() => addComment(c.id)} className="btn btn-primary disabled:opacity-60">등록</button>
                      </div>
                    )}

                    {c.replies.length > 0 && (
                      <ul className="mt-2 space-y-2 border-l-2 border-[var(--border)] pl-3">
                        {c.replies.map((r) => (
                          <li key={r.id}>
                            <div className="flex items-center gap-2 text-[12px] text-[var(--text-subtle)]">
                              <span className="font-semibold text-[var(--text)]">{r.author}</span>
                              <span>{shortDate(r.createdAt)}</span>
                              {r.mine && (
                                <button type="button" onClick={() => removeComment(r.id)} className="ml-auto py-1 underline-offset-2 hover:underline">삭제</button>
                              )}
                            </div>
                            <p className="whitespace-pre-line text-[13.5px] leading-relaxed text-[var(--text-muted)]">{r.body}</p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </li>
              ))}
              {comments.length === 0 && (
                <li className="py-3 text-center text-[13px] text-[var(--text-subtle)]">첫 댓글을 남겨 보세요.</li>
              )}
            </ul>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                className="flex-1 rounded-xl border border-[var(--border)] px-3.5 py-2.5 text-[15px]"
                value={draft}
                maxLength={LIMITS.comment}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={`${me} 님으로 댓글 쓰기`}
                aria-label="댓글"
              />
              <button type="button" disabled={busy} onClick={() => addComment(null)} className="btn btn-primary disabled:opacity-60">댓글 등록</button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
