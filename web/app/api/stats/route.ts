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
        // 라우트 자체는 5분 캐시 — 아래 CDN 헤더(s-maxage=300)와 같은 값. 뒤의 DB 읽기(publicDb)는
        // 공개 데이터 공통 30분(lib/supabase.ts PUBLIC_REVALIDATE, 상세 revalidate 와 같은 값)이다
        "Cache-Control": "public, max-age=300, s-maxage=300, stale-while-revalidate=600",
      },
    });
  } catch (err) {
    console.error("[api/stats]", err);
    return NextResponse.json({ error: "통계를 불러올 수 없습니다" }, { status: 500 });
  }
}
