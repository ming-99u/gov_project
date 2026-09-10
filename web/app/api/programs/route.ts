import { NextRequest, NextResponse } from "next/server";
import { listPrograms } from "@/lib/db";
import { VALID_REGIONS } from "@/lib/regions";
import { CATEGORIES } from "@/lib/constants";

export const runtime = "edge";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const cat = searchParams.get("cat") || "전체";
  const q = searchParams.get("q") || "";
  const region = searchParams.get("region") || "";
  const sigungu = searchParams.get("sigungu") || "";
  const sort = searchParams.get("sort") || "latest";
  const pageSize = Math.min(parseInt(searchParams.get("pageSize") || "30", 10) || 30, 100);
  const offset = searchParams.get("offset") || "";

  // 허용 목록 검증
  const validCat =
    cat !== "전체" && (CATEGORIES as readonly string[]).includes(cat) ? cat : null;
  const validRegion = region && VALID_REGIONS.has(region) ? region : null;

  try {
    const data = await listPrograms({
      cat: validCat,
      q,
      region: validRegion,
      sigungu,
      sort,
      pageSize,
      offset,
    });

    return NextResponse.json(data, {
      headers: { "Cache-Control": "s-maxage=300, stale-while-revalidate" },
    });
  } catch (err) {
    console.error("[api/programs]", err);
    return NextResponse.json({ error: "데이터를 불러올 수 없습니다" }, { status: 500 });
  }
}
