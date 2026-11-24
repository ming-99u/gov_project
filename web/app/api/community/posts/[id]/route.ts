/**
 * 게시판 글 하나 — 상세 · 수정 · 삭제
 *   GET                     → { post, comments, loggedIn }
 *                             댓글은 로그인 회원에게만 내려간다(비로그인은 빈 배열).
 *   PATCH { title, content, category, tip* }  작성자 본인
 *         { hidden: true|false }              운영자만 (지우지 않고 가리기)
 *   DELETE                  작성자 본인
 */
import { NextRequest, NextResponse } from "next/server";
import { currentMember } from "@/lib/current-member";
import { currentAdmin } from "@/lib/admin";
import { deletePost, getCommunityPost, listComments, setPostHidden, updatePost } from "@/lib/community";
import { isUuid, validatePostInput } from "@/lib/community-rules";

export const dynamic = "force-dynamic";

const notFound = () => NextResponse.json({ error: "글을 찾을 수 없어요" }, { status: 404 });

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  try {
    const member = await currentMember().catch(() => null);
    const viewer = { memberId: member?.id ?? null, fresh: !!member };
    const found = await getCommunityPost(id, viewer);
    if (!found) return notFound();
    // 댓글은 회원 전용 — 비로그인 응답에는 댓글 본문이 들어가지 않는다
    const comments = member ? await listComments(id, viewer) : [];
    return NextResponse.json({ post: found.post, comments, loggedIn: !!member });
  } catch (err) {
    console.error("[api/community/posts/[id] GET]", err);
    return NextResponse.json({ error: "글을 불러오지 못했어요" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  const body = await req.json().catch(() => ({}));

  // 운영자 숨김 — 글 내용과 무관한 별도 조작이라 먼저 처리한다
  if (typeof (body as { hidden?: unknown }).hidden === "boolean") {
    const admin = await currentAdmin().catch(() => null);
    if (!admin) return NextResponse.json({ error: "운영자만 할 수 있어요" }, { status: 403 });
    try {
      await setPostHidden(id, (body as { hidden: boolean }).hidden);
      return NextResponse.json({ ok: true, hidden: (body as { hidden: boolean }).hidden });
    } catch (err) {
      console.error("[api/community/posts/[id] PATCH hidden]", err);
      return NextResponse.json({ error: "숨김 처리하지 못했어요" }, { status: 500 });
    }
  }

  const member = await currentMember().catch(() => null);
  if (!member) return NextResponse.json({ error: "로그인이 필요해요" }, { status: 401 });
  const parsed = validatePostInput(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  try {
    const ok = await updatePost(member.id, id, parsed.value);
    if (!ok) return NextResponse.json({ error: "내가 쓴 글만 고칠 수 있어요" }, { status: 403 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/community/posts/[id] PATCH]", err);
    return NextResponse.json({ error: "글을 고치지 못했어요" }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  const member = await currentMember().catch(() => null);
  if (!member) return NextResponse.json({ error: "로그인이 필요해요" }, { status: 401 });
  try {
    const ok = await deletePost(member.id, id);
    if (!ok) return NextResponse.json({ error: "내가 쓴 글만 지울 수 있어요" }, { status: 403 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/community/posts/[id] DELETE]", err);
    return NextResponse.json({ error: "글을 지우지 못했어요" }, { status: 500 });
  }
}
