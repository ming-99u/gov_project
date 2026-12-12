import { NextRequest, NextResponse } from "next/server";
import { listPrograms } from "@/lib/db";
import { corsHeaders, guardOffsetTraversal } from "@/lib/api-guard";
import { normalizeSido } from "@/lib/regions";
import { CATEGORIES } from "@/lib/constants";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const cat = searchParams.get("cat") || "전체";
  const q = searchParams.get("q") || "";
  const region = searchParams.get("region") || "";
  const sigungu = searchParams.get("sigungu") || "";
  const sort = searchParams.get("sort") || "deadline";
  // 한 장 건수 — pageSize(원래 이름) 또는 limit(바깥 문서·에이전트가 흔히 쓰는 이름) 둘 다 받는다 (2026-12-12)
  const pageSize = Math.min(parseInt(searchParams.get("pageSize") || searchParams.get("limit") || "30", 10) || 30, 100);
  const offset = searchParams.get("offset") || "";

  // 허용 목록 검증
  const validCat =
    cat !== "전체" && (CATEGORIES as readonly string[]).includes(cat) ? cat : null;
  const validRegion = normalizeSido(region);

  // 잦은 offset 순회 차단 — DB 를 읽기 전에 끝낸다. offset 0(첫 장·필터 변경)은 세지 않는다.
  const limit = guardOffsetTraversal(req, Number.parseInt(offset || "0", 10) || 0);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "요청이 너무 잦습니다. 잠시 뒤 다시 시도해 주세요", code: "RATE_LIMITED" },
      {
        status: 429,
        headers: { ...corsHeaders(req), "Retry-After": String(limit.retryAfter), "Cache-Control": "no-store" },
      }
    );
  }

  try {
    const data = await listPrograms({
      includeCommon: searchParams.get("common") === "1",
      cat: validCat,
      q,
      region: validRegion,
      sigungu,
      sort,
      pageSize,
      offset,
    });

    return NextResponse.json(data, {
      // 2026-12-12: 5분(300) → 1시간. 공고는 하루 한 번(수집 뒤 재배포)만 바뀌고, 이 응답은 같은 검색어·
      // 필터·페이지를 에이전트·크롤러가 짧은 시간에 거듭 부른다. 짧은 캐시는 그릴 때마다 Supabase 행을
      // 다시 읽게 만드는 가장 큰 이유였다. 바뀐 글은 재배포와 함께 새로 읽힌다.
      headers: { ...corsHeaders(req), "Cache-Control": "public, max-age=60, s-maxage=3600, stale-while-revalidate=86400" },
    });
  } catch (err) {
    console.error("[api/programs]", err);
    const message = err instanceof Error ? err.message : String(err);
    const unavailable = /gateway timeout|fetch failed|timed out|timeout/i.test(message);
    return NextResponse.json(
      {
        error: unavailable
          ? "지원 데이터 서버가 응답하지 않습니다. Supabase 프로젝트 상태를 확인해 주세요."
          : "데이터를 불러올 수 없습니다",
        code: unavailable ? "DATA_PROVIDER_UNAVAILABLE" : "PROGRAMS_QUERY_FAILED",
      },
      { status: unavailable ? 503 : 500, headers: { "Retry-After": "30" } }
    );
  }
}
