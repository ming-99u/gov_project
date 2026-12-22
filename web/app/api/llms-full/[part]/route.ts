/**
 * GET /api/llms-full/{part} — `/llms-full-{part}.txt` 가 rewrite 로 도착하는 자리 (2026-12-22).
 *
 * 공개 지원사업을 300건 안팎씩 나눈 파일 하나를 돌려준다. 배포 때 파일 수만큼 미리 만들어 두고
 * (generateStaticParams), 그 뒤에 생긴 번호는 요청 때 한 번 그린다(dynamicParams 기본 true).
 * 없는 번호는 404 — 다른 경로로 새지 않게 목록에 있는 번호만 받는다.
 */
import { NextRequest } from "next/server";
import { listProgramsForLlms } from "@/lib/db";
import { llmsFullPartLines, llmsFullParts } from "@/lib/llms-full";
import { SITE_URL } from "@/lib/site";

export const revalidate = false;

export async function generateStaticParams() {
  const programs = await listProgramsForLlms().catch(() => []);
  const parts = llmsFullParts(programs.length, SITE_URL);
  return (parts.length ? parts : [{ part: 1 }]).map((p) => ({ part: String(p.part) }));
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ part: string }> }) {
  const { part } = await params;
  const programs = await listProgramsForLlms().catch(() => []);
  const lines = llmsFullPartLines(programs, Number(part), SITE_URL);
  if (!lines) {
    return new Response("없는 파일 번호입니다. 목차는 /llms-full.txt 에 있습니다.\n", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "s-maxage=3600, stale-while-revalidate=86400" },
  });
}
