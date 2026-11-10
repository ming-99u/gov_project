import { NextResponse } from "next/server";
import { getProgramStats } from "@/lib/stats";

export const runtime = "edge";

export async function GET() {
  try {
    const stats = await getProgramStats();
    return NextResponse.json(stats, {
      headers: {
        // 목록·상세와 같은 5분 (lib/supabase.ts PUBLIC_REVALIDATE). 예전엔 CDN 에 1시간이라 새 글이 떠도 건수만 한 시간 늦을 수 있었다
        "Cache-Control": "public, max-age=300, s-maxage=300, stale-while-revalidate=600",
      },
    });
  } catch (err) {
    console.error("[api/stats]", err);
    return NextResponse.json({ error: "통계를 불러올 수 없습니다" }, { status: 500 });
  }
}
