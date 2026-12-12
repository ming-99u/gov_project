import { NextResponse } from "next/server";
import { getProgramStats } from "@/lib/stats";

// 통계는 입력이 없는 GET 이라 라우트를 캐시한다 — 홈·필터가 부를 때마다 RPC 를 다시 돌리지 않는다.
// 2026-12-03: 5분 ISR → 배포 때 생성. 재생성이 요청 안에서 죽으면 이 API 가 500 으로 굳었다(docs/isr-cache.md).
// 화면은 아래 Cache-Control(max-age=300)대로 브라우저에서 5분마다 다시 받는다.
export const revalidate = false;

export async function GET() {
  try {
    const stats = await getProgramStats();
    return NextResponse.json(stats, {
      headers: {
        // 라우트 자체는 배포 때 한 번 그리고, CDN 에는 1시간 둔다(2026-12-12: 300 → 3600).
        // 통계·건수는 하루 한 번(수집 뒤 재배포)만 바뀌고, 짧은 캐시는 필터를 건드릴 때마다
        // 같은 집계를 다시 요청하게 만든다. 브라우저는 5분 그대로 — 화면 숫자가 오래 굳지 않게.
        "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
      },
    });
  } catch (err) {
    console.error("[api/stats]", err);
    return NextResponse.json({ error: "통계를 불러올 수 없습니다" }, { status: 500 });
  }
}
