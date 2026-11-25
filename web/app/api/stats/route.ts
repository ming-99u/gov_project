import { NextResponse } from "next/server";
import { getProgramStats } from "@/lib/stats";

// 통계는 입력이 없는 GET 이라 라우트 자체를 5분 캐시한다 — 홈·필터가 부를 때마다 RPC 를 다시 돌리지 않는다
export const revalidate = 300;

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
