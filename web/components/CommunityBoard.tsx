"use client";

/**
 * 전체 회원 게시판(/community) — 후기 모아보기 · 질문 · 건의·제보.
 *
 * 비로그인: 제목 + 본문 앞 2줄까지. 본문 전체와 댓글은 상세에서 로그인해야 열린다.
 * 로그인: 전체 열람·작성·내 글 수정/삭제.
 * 처음 그림(초기 HTML)은 서버가 비로그인 판으로 그려 두고, 이 컴포넌트가 로그인 상태에 맞게 다시 받는다.
 */
import { Banner } from "@astryxdesign/core/Banner";
import { Card } from "@astryxdesign/core/Card";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { Button } from "@astryxdesign/core/Button";
import { useCallback, useEffect, useState } from "react";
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
      <Card elevation="low" padding={5}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <VStack gap={1.5}>
            <Heading level={1}>회원 후기·꿀팁 &amp; 질문</Heading>
            <Text as="p" display="block" size="sm" color="secondary">
              신청하며 겪은 결과·소요기간·막혔던 점과 서류·자격 질문을 모았어요. 공개된 후기를 정리한 글과 회원이 직접 쓴 글이 함께 있어요.
              {!loggedIn && " 글 목록과 앞부분은 누구나 볼 수 있고, 전체 내용과 댓글은 로그인하면 열려요."}
            </Text>
          </VStack>
          {loggedIn ? (
            <Button label={writing ? "닫기" : "글쓰기"} variant="primary" onClick={() => { setEditing(null); setComposerProgram(null); setWriting((v) => !v); }} />
          ) : (
            <Button label="로그인하고 글쓰기" variant="primary" href={loginHref} />
          )}
        </div>

        <nav aria-label="게시판 분류" className="mt-4 flex flex-wrap gap-1.5">
          {tabs.map((t) => (
            <ToggleButton
              key={t.value ?? "all"}
              label={t.label}
              isPressed={category === t.value}
              onPressedChange={() => setCategory(t.value)}
            />
          ))}
        </nav>
      </Card>

      {notice && <Banner status="info" title={notice} role="status" />}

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
        <Card padding={8}>
          <Text as="p" display="block" justify="center" size="sm" color="secondary">
            회원 게시판을 준비하고 있어요. 곧 이 자리에서 후기와 질문을 볼 수 있어요.
          </Text>
        </Card>
      ) : data.items.length === 0 ? (
        <Card>
          <EmptyState
            isCompact
            title={category ? "이 분류에는 아직 글이 없어요" : "아직 등록된 글이 없어요"}
            description="첫 글을 남기면 다음 사람에게 가장 큰 도움이 돼요."
          />
        </Card>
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
          <Button
            label={loading ? "불러오는 중…" : "더 보기"}
            variant="secondary"
            isDisabled={loading}
            onClick={() => load(category, data.items.length)}
          />
        </div>
      )}

      {!loggedIn && data.items.length > 0 && (
        <Card variant="muted" padding={5}>
          <VStack gap={1} align="center">
            <Text weight="semibold" justify="center">본문 전체와 댓글은 회원에게 열려요</Text>
            <Text size="sm" color="secondary" justify="center">무료로 가입하면 후기를 끝까지 읽고, 내 경험도 남길 수 있어요.</Text>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <Button label="로그인" variant="primary" href={loginHref} />
              <Button label="회원가입" variant="secondary" href={`/auth/signup?callbackUrl=${encodeURIComponent(pathname)}`} />
            </div>
          </VStack>
        </Card>
      )}
    </div>
  );
}
