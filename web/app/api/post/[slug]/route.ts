/**
 * GET /api/post/{slug} — 쿼리형(`?slug=…`)과 같은 응답.
 *
 * 2026-12-16 점검: 경로형으로 부르는 에이전트가 404 를 받았다. 주소의 슬러그는 Next 가
 * 이미 퍼센트 디코딩해 주므로 그대로 넘긴다.
 */
import { NextRequest } from "next/server";
import { postResponse } from "@/lib/post-api";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return postResponse(slug);
}
