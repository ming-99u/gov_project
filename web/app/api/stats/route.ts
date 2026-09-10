import { NextResponse } from "next/server";
import { fetchProgramStats } from "@/lib/db";
import { normalizeSido } from "@/lib/regions";
import { CATEGORIES } from "@/lib/constants";

export const runtime = "edge";

export async function GET() {
  try {
    // program_stats() RPC 가 (category, region, cnt) 로 이미 집계해 반환합니다.
    const rows = await fetchProgramStats();

    let total = 0;
    const byCategory: Record<string, number> = {};
    const byRegion: Record<string, number> = {};
    const byRegionByCategory: Record<string, Record<string, number>> = {};

    CATEGORIES.forEach((cat) => {
      byCategory[cat] = 0;
      byRegionByCategory[cat] = {};
    });

    rows.forEach((row) => {
      const cnt = Number(row.cnt) || 0;
      total += cnt;

      const cat = row.category ?? "";
      const sido = row.region ? normalizeSido(row.region) : null;

      if (cat && byCategory[cat] !== undefined) byCategory[cat] += cnt;
      if (sido) byRegion[sido] = (byRegion[sido] ?? 0) + cnt;
      if (cat && sido && byRegionByCategory[cat] !== undefined) {
        byRegionByCategory[cat][sido] = (byRegionByCategory[cat][sido] ?? 0) + cnt;
      }
    });

    return NextResponse.json(
      { total, byCategory, byRegion, byRegionByCategory },
      {
        headers: {
          "Cache-Control":
            "public, max-age=300, s-maxage=3600, stale-while-revalidate=600",
        },
      }
    );
  } catch (err) {
    console.error("[api/stats]", err);
    return NextResponse.json({ error: "통계를 불러올 수 없습니다" }, { status: 500 });
  }
}
