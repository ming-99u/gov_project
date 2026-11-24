"use client";

/**
 * 전체 회원 게시판(/community) — 후기 모아보기 · 질문 · 건의·제보.
 *
 * 비로그인: 제목 + 본문 앞 2줄까지. 본문 전체와 댓글은 상세에서 로그인해야 열린다.
 * 로그인: 전체 열람·작성·내 글 수정/삭제.
 * 처음 그림(초기 HTML)은 서버가 비로그인 판으로 그려 두고, 이 컴포넌트가 로그인 상태에 맞게 다시 받는다.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import CommunityComposer from "./CommunityComposer";
import CommunityPostCard from "./CommunityPostCard";
import { COMMUNITY_CATEGORIES, parseWriteIntent, type CommunityCategory } from "@/lib/community-rules";
import type { CommunityPost, PostList } from "@/lib/community-types";

interface Props {
  initial: PostList;
}

const PAGE = 20;

export default function CommunityBoard({ initial }: Props) {
  const { status } = useSession();
  const pathname = usePathname();
  const [category, setCategory] = useState<CommunityCategory | null>(null);
  const [data, setData] = useState<PostList>(initial);
  const [loading, setLoading] = useState(false);
  const [writing, setWriting] = useState(false);
  const [editing, setEditing] = useState<CommunityPost | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** 카드에서 넘겨준 지원사업 — 작성 폼이 미리 그 사업을 물고 있다 */
  const [composerProgram, setComposerProgram] = useState<{ id: string; name: string } | null>(null);
  /** 로그인 뒤에도 "이 사업 후기" 의도가 남도록 주소 조건을 붙인다 */
  const [loginHref, setLoginHref] = useState(`/auth/login?callbackUrl=${encodeURIComponent(pathname)}`);

  const loggedIn = status === "authenticated";

  // 카드의 "후기 쓰기" 링크(?write=1&program_id=…)로 들어오면 작성 폼을 바로 열고 그 사업을 골라 둔다
  useEffect(() => {
    const search = window.location.search || "";
    setLoginHref(`/auth/login?callbackUrl=${encodeURIComponent(pathname + search)}`);
    const intent = parseWriteIntent(search);
    if (intent.write) {
      setWriting(true);
      if (intent.programId) setComposerProgram({ id: intent.programId, name: intent.programName ?? "" });
    }
  }, [pathname]);

  /** offset 을 인자로 받는다 — 목록 길이에 기대면 "더 보기" 마다 함수가 새로 만들어져 다시 불러온다 */
  const load = useCallback(async (cat: CommunityCategory | null, offset = 0) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: String(PAGE) });
      if (cat) qs.set("category", cat);
      if (offset > 0) qs.set("offset", String(offset));
      const res = await fetch(`/api/community/posts?${qs.toString()}`, { cache: "no-store" });
      if (!res.ok) return;
      const next = (await res.json()) as PostList;
      setData((prev) => (offset > 0 ? { ...next, items: [...prev.items, ...next.items] } : next));
    } catch {
      /* 초기값 유지 */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (status === "loading") return;
    void load(category);
  }, [status, category, load]);

  async function remove(post: CommunityPost) {
    if (!window.confirm("이 글을 지울까요? 달린 댓글도 함께 지워져요.")) return;
    const res = await fetch(`/api/community/posts/${post.id}`, { method: "DELETE" });
    setNotice(res.ok ? "글을 지웠어요." : "글을 지우지 못했어요. 잠시 뒤 다시 시도해 주세요.");
    if (res.ok) await load(category);
  }

  const tabs: { value: CommunityCategory | null; label: string }[] = [
    { value: null, label: "전체" },
    ...COMMUNITY_CATEGORIES.map((c) => ({ value: c.value as CommunityCategory, label: c.label })),
  ];
  const hasMore = data.items.length < data.total;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-[var(--text)]" style={{ letterSpacing: "-0.03em" }}>회원 후기·꿀팁 &amp; 질문</h1>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
              직접 신청해 본 회원이 남긴 결과·소요기간·막혔던 점, 그리고 서류·자격 질문을 모았어요.
              {!loggedIn && " 글 목록과 앞부분은 누구나 볼 수 있고, 전체 내용과 댓글은 로그인하면 열려요."}
            </p>
          </div>
          {loggedIn ? (
            <button
              type="button"
              onClick={() => { setEditing(null); setComposerProgram(null); setWriting((v) => !v); }}
              className="btn btn-primary"
            >
              {writing ? "닫기" : "글쓰기"}
            </button>
          ) : (
            <Link href={loginHref} className="btn btn-primary">로그인하고 글쓰기</Link>
          )}
        </div>

        <nav aria-label="게시판 분류" className="mt-4 flex flex-wrap gap-1.5">
          {tabs.map((t) => (
            <button
              key={t.value ?? "all"}
              type="button"
              onClick={() => setCategory(t.value)}
              aria-pressed={category === t.value}
              className={`rounded-full border px-3.5 py-2 text-[13.5px] font-semibold ${
                category === t.value
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"
                  : "border-[var(--border)] bg-white text-[var(--text-muted)] hover:border-[var(--border-strong)]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </div>

      {notice && <p role="status" className="rounded-xl bg-white px-3 py-2 text-[13px] text-[var(--text-muted)]">{notice}</p>}

      {writing && loggedIn && (
        <CommunityComposer
          key={editing?.id ?? `new-${category ?? "all"}-${composerProgram?.id ?? "none"}`}
          defaultCategory={category ?? "review"}
          programId={composerProgram?.id ?? null}
          programName={composerProgram?.name ?? null}
          allowProgramChange
          editing={editing}
          onSaved={async () => {
            setWriting(false);
            setEditing(null);
            setComposerProgram(null);
            setNotice(editing ? "글을 고쳤어요." : "글을 남겼어요. 고마워요!");
            // 한 번 쓴 뒤 새로고침해도 작성 폼이 다시 열리지 않게 주소를 정리한다
            if (typeof window !== "undefined" && window.location.search) {
              window.history.replaceState({}, "", window.location.pathname);
            }
            await load(category);
          }}
          onCancel={() => { setWriting(false); setEditing(null); setComposerProgram(null); }}
        />
      )}

      {!data.ready ? (
        <p className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-white px-4 py-10 text-center text-[13.5px] text-[var(--text-subtle)]">
          회원 게시판을 준비하고 있어요. 곧 이 자리에서 후기와 질문을 볼 수 있어요.
        </p>
      ) : data.items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-white px-4 py-10 text-center">
          <p className="text-[15px] font-semibold text-[var(--text)]">
            {category ? "이 분류에는 아직 글이 없어요" : "아직 등록된 글이 없어요"}
          </p>
          <p className="mt-1 text-[13px] text-[var(--text-muted)]">첫 글을 남기면 다음 사람에게 가장 큰 도움이 돼요.</p>
        </div>
      ) : (
        <ul className={`space-y-2.5 ${loading ? "opacity-60" : ""}`}>
          {data.items.map((post) => (
            <li key={post.id}>
              <CommunityPostCard
                post={post}
                href={`/community/${post.id}`}
                clamp={loggedIn ? 3 : 2}
                onEdit={loggedIn ? (p) => { setEditing(p); setWriting(true); } : undefined}
                onDelete={loggedIn ? remove : undefined}
              />
            </li>
          ))}
        </ul>
      )}

      {hasMore && (
        <div className="text-center">
          <button
            type="button"
            disabled={loading}
            onClick={() => load(category, data.items.length)}
            className="rounded-xl border border-[var(--border)] bg-white px-4 py-2.5 text-[13.5px] font-medium text-[var(--text-muted)] disabled:opacity-60"
          >
            {loading ? "불러오는 중…" : "더 보기"}
          </button>
        </div>
      )}

      {!loggedIn && data.items.length > 0 && (
        <div className="rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-5 text-center">
          <p className="text-[14px] font-semibold text-[var(--text)]">본문 전체와 댓글은 회원에게 열려요</p>
          <p className="mt-1 text-[13px] text-[var(--text-muted)]">무료로 가입하면 후기를 끝까지 읽고, 내 경험도 남길 수 있어요.</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <Link href={loginHref} className="btn btn-primary">로그인</Link>
            <Link href={`/auth/signup?callbackUrl=${encodeURIComponent(pathname)}`} className="btn btn-secondary">회원가입</Link>
          </div>
        </div>
      )}
    </div>
  );
}
