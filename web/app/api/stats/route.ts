import { NextResponse } from "next/server";
import { getProgramStats } from "@/lib/stats";

export const runtime = "edge";

export async function GET() {
  try {
    const stats = await getProgramStats();
    return NextResponse.json(stats, {
      headers: {
        "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=600",
      },
    });
  } catch (err) {
    console.error("[api/stats]", err);
    return NextResponse.json({ error: "통계를 불러올 수 없습니다" }, { status: 500 });
  }
}
