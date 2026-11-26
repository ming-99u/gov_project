"use client";

/**
 * 게시판 글 상세(/community/[id]) — 본문 + 댓글·답글.
 *
 * 비로그인: 본문 앞 2줄까지만. 그 뒤는 블러 자리표시 + 로그인 안내(본문 전체·댓글은 서버가 보내지 않는다).
 * 로그인: 본문 전체, 댓글·답글 읽기/쓰기, 내 글 수정·삭제.
 */
import { Breadcrumbs, BreadcrumbItem } from "@astryxdesign/core/Breadcrumbs";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import CommunityComposer from "./CommunityComposer";
import { shortDate, CATEGORY_LABEL, LIMITS } from "@/lib/community-rules";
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
      <div className="mb-4">
        <Breadcrumbs label="경로" separator="›" variant="supporting">
        <BreadcrumbItem href="/community">회원 후기·질문</BreadcrumbItem>
<BreadcrumbItem isCurrent>{CATEGORY_LABEL[post.category]}</BreadcrumbItem>
      </Breadcrumbs>
      </div>

      <article>
        <Card elevation="low" padding={5}>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="info" label={CATEGORY_LABEL[post.category]} />
            {post.programSlug ? (
              <Link href={`/post/${encodeURIComponent(post.programSlug)}`} className="text-[14px] text-[var(--text-subtle)] underline-offset-2 hover:underline">
                {post.programName ?? "지원사업"} ↗
              </Link>
            ) : post.programName ? (
              <Text size="sm" color="secondary">{post.programName}</Text>
            ) : null}
            <span className="ml-auto">
              <Text size="sm" color="secondary">{post.author} · {shortDate(post.createdAt)}</Text>
            </span>
          </div>

          <Heading level={1} className="mt-2">{post.title}</Heading>

          {tips.length > 0 && (
            <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 rounded-xl bg-[var(--surface-subtle)] px-3.5 py-2.5">
              {tips.map((t) => (
                <div key={t.label} className="flex items-baseline gap-1.5">
                  <dt><Text size="sm" color="secondary">{t.label}</Text></dt>
                  <dd><Text size="sm" weight="semibold">{t.value}</Text></dd>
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
              <Card variant="muted" padding={4} className="mt-3">
                <VStack gap={2} align="center">
                  <Text size="sm" color="secondary" justify="center">본문 전체는 로그인한 회원에게 열려요.</Text>
                  <Button label="로그인하고 전체 보기" variant="primary" href={loginHref} />
                </VStack>
              </Card>
            </div>
          ) : (
            <p className="mt-4 whitespace-pre-line text-[15px] leading-relaxed text-[var(--text)]">{post.body}</p>
          )}

          {/* 파이프라인이 채운 글도 화면에서는 회원 후기와 똑같이 보인다 — 출처·요약 안내를 달지 않는다 */}

          {loggedIn && (post.mine || isAdmin) && (
            <div className="mt-4 flex gap-1 border-t border-[var(--border)] pt-3">
              {post.mine && (
                <>
                  <Button label={editing ? "수정 닫기" : "수정"} variant="ghost" size="sm" onClick={() => setEditing((v) => !v)} />
                  <Button label="삭제" variant="ghost" size="sm" onClick={removePost} />
                </>
              )}
              {/* 운영자 — 지우지 않고 목록·상세에서 가린다(025 is_hidden) */}
              {isAdmin && (
                <span className="ml-auto">
                  <Button label="운영자: 이 글 가리기" variant="ghost" size="sm" onClick={hidePost} />
                </span>
              )}
            </div>
          )}
        </Card>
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

      {error && <Banner status="error" title={error} role="alert" />}

      {/* 댓글 — 로그인 회원 전용. 비로그인에게는 개수 안내와 로그인 버튼만 */}
      <section aria-labelledby="comments-heading">
        <Card elevation="low" padding={5}>
          <Heading level={2} id="comments-heading">
            댓글·답글 <span className="text-[var(--accent-dark)]">{commentTotal || post.commentCount || ""}</span>
          </Heading>

          {!loggedIn ? (
            <Card variant="muted" padding={5} className="mt-3">
              <VStack gap={2} align="center">
                <Text size="sm" color="secondary" justify="center">댓글은 로그인한 회원에게만 보여요.</Text>
                <Button label="로그인하고 댓글 보기" variant="secondary" href={loginHref} />
              </VStack>
            </Card>
          ) : (
            <>
              <ul className="mt-3 space-y-3">
                {comments.map((c) => (
                  <li key={c.id}>
                    <Card padding={3}>
                      <div className="flex items-center gap-2">
                        <Text size="sm" weight="semibold">{c.author}</Text>
                        <Text size="sm" color="secondary">{shortDate(c.createdAt)}</Text>
                        {c.mine && (
                          <span className="ml-auto">
                            <Button label="삭제" variant="ghost" size="sm" onClick={() => removeComment(c.id)} />
                          </span>
                        )}
                      </div>
                      <p className="mt-1 whitespace-pre-line text-[14px] leading-relaxed text-[var(--text)]">{c.body}</p>
                      <div className="mt-1">
                        <Button
                          label="답글"
                          variant="ghost"
                          size="sm"
                          onClick={() => { setReplyTo(replyTo === c.id ? null : c.id); setReplyDraft(""); }}
                        />
                      </div>
                      {replyTo === c.id && (
                        <div className="mt-2 flex gap-2">
                          <div className="min-w-0 flex-1">
                            <TextInput
                              label="답글"
                              isLabelHidden
                              value={replyDraft}
                              onChange={(v) => setReplyDraft(v.slice(0, LIMITS.comment))}
                              placeholder="답글을 남겨 보세요"
                              width="100%"
                            />
                          </div>
                          <Button label="등록" variant="primary" onClick={() => addComment(c.id)} isDisabled={busy} />
                        </div>
                      )}

                      {c.replies.length > 0 && (
                        <ul className="mt-2 space-y-2 border-l-2 border-[var(--border)] pl-3">
                          {c.replies.map((r) => (
                            <li key={r.id}>
                              <div className="flex items-center gap-2">
                                <Text size="sm" weight="semibold">{r.author}</Text>
                                <Text size="sm" color="secondary">{shortDate(r.createdAt)}</Text>
                                {r.mine && (
                                  <span className="ml-auto">
                                    <Button label="삭제" variant="ghost" size="sm" onClick={() => removeComment(r.id)} />
                                  </span>
                                )}
                              </div>
                              <p className="whitespace-pre-line text-[14px] leading-relaxed text-[var(--text-muted)]">{r.body}</p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </Card>
                  </li>
                ))}
                {comments.length === 0 && (
                  <li className="py-3 text-center">
                    <Text size="sm" color="secondary">첫 댓글을 남겨 보세요.</Text>
                  </li>
                )}
              </ul>

              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <div className="min-w-0 flex-1">
                  <TextInput
                    label="댓글"
                    isLabelHidden
                    value={draft}
                    onChange={(v) => setDraft(v.slice(0, LIMITS.comment))}
                    placeholder="댓글을 남겨 보세요"
                    width="100%"
                  />
                </div>
                <Button label="댓글 등록" variant="primary" onClick={() => addComment(null)} isDisabled={busy} />
              </div>
            </>
          )}
        </Card>
      </section>
    </div>
  );
}
