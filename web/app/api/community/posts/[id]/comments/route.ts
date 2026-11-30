/**
 * 글의 댓글·답글 API — 읽기는 누구나, 쓰기는 로그인 회원만 (2026-11-30 부터)
 *   GET                        → { comments }        비로그인도 읽는다
 *   POST  { content, parentId? } → { id }   (답글은 한 단계까지만)  로그인 회원
 *   DELETE ?commentId=...      → { ok }     내 댓글만
 */
import { NextRequest, NextResponse } from "next/server";
import { currentMember } from "@/lib/current-member";
import { createComment, deleteComment, listComments } from "@/lib/community";
import { isUuid, maskAuthor, validateCommentInput } from "@/lib/community-rules";

export const dynamic = "force-dynamic";

const unauthorized = () => NextResponse.json({ error: "로그인이 필요해요" }, { status: 401 });

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "글을 찾을 수 없어요" }, { status: 404 });
  // 누구나 읽는다 — 로그인한 회원은 방금 쓴 댓글이 보이도록 캐시를 건너뛴다
  const member = await currentMember().catch(() => null);
  try {
    return NextResponse.json({ comments: await listComments(id, { memberId: member?.id ?? null, fresh: !!member }) });
  } catch (err) {
    console.error("[api/community/comments GET]", err);
    return NextResponse.json({ error: "댓글을 불러오지 못했어요" }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "글을 찾을 수 없어요" }, { status: 404 });
  const member = await currentMember().catch(() => null);
  if (!member) return unauthorized();

  const body = await req.json().catch(() => ({}));
  const parsed = validateCommentInput(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  try {
    const { id: commentId } = await createComment(member.id, maskAuthor(member.name), id, parsed.value);
    const comments = await listComments(id, { memberId: member.id, fresh: true });
    return NextResponse.json({ id: commentId, comments });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    // "답글에는 다시 답글을…" 같은 사용자에게 보여 줄 안내는 400 으로
    if (/답글|찾지 못했어요/.test(msg)) return NextResponse.json({ error: msg }, { status: 400 });
    console.error("[api/community/comments POST]", err);
    return NextResponse.json({ error: "댓글을 저장하지 못했어요" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const commentId = req.nextUrl.searchParams.get("commentId") ?? "";
  if (!isUuid(id) || !isUuid(commentId)) return NextResponse.json({ error: "댓글을 찾을 수 없어요" }, { status: 404 });
  const member = await currentMember().catch(() => null);
  if (!member) return unauthorized();
  try {
    const ok = await deleteComment(member.id, id, commentId);
    if (!ok) return NextResponse.json({ error: "내가 쓴 댓글만 지울 수 있어요" }, { status: 403 });
    const comments = await listComments(id, { memberId: member.id, fresh: true });
    return NextResponse.json({ ok: true, comments });
  } catch (err) {
    console.error("[api/community/comments DELETE]", err);
    return NextResponse.json({ error: "댓글을 지우지 못했어요" }, { status: 500 });
  }
}
