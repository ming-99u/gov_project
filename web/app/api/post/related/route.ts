/**
 * 상세 페이지 하단 칸 재료 — "같은 지역에서 받을 수 있는 다른 지원", "이런 지원사업도 있어요", 원문 변경 이력.
 *
 * 2026-11-25 이전에는 상세 페이지 서버 렌더(ISR 재생성)가 이 세 가지를 직접 조회하고 카드까지 그렸다.
 * 그 무게 때문에 Workers 무료 플랜 CPU 10ms 를 넘겨 142건 중 21건의 재생성이 계속 실패하고
 * 캐시가 STALE 에 고정됐다(그중 10건은 25분 넘게 그대로). 이제 페이지는 만들어 둔 HTML 을 그대로 주고,
 * 이 칸들은 방문자 브라우저가 이 API 로 받아 그린다. SEO 본문은 서버 HTML 에 그대로 남아 있다.
 *
 * GET /api/post/related?slug=&cat=&region=&district=&id=&title=&target=
 *   → { same: ProgramRecord[], related: ProgramRecord[], changes: ProgramChange[] }
 *   값이 없거나 이상해도 200 + 빈 목록으로 답한다 (하단 칸이 비는 것이지 페이지가 깨지는 것이 아니다)
 *
 * 2026-12-14 점검: `?slug=` 만 온 호출(에이전트가 llms.txt 예시를 그대로 부르는 모양)에서 기준값이
 * 전부 비어 점수식이 아무 차이도 못 만들었고, 그래서 인기순 4건(벤처확인…)이 슬러그와 무관하게 늘
 * 같은 카드로 나왔다. 이제 넘어온 값이 비면 **글 자신의 분야·지역·제목**을 DB 에서 읽어 기준으로 쓴다.
 * 글도 못 찾고 쓸 기준도 없으면 무관한 글을 채우지 않고 빈 목록을 준다.
 * 2026-12-15: 지원 대상(target)도 기준값으로 받는다 — 제목만으로는 낱말이 모자라 무관한 글이 채워졌다.
 */
import { NextRequest, NextResponse } from "next/server";
import { findProgramSignals, listDetailRelated, listProgramChanges } from "@/lib/db";
import { keywordsOf, seedFrom } from "@/lib/recommend";

const EMPTY = { same: [], related: [], changes: [] };

/** 값이 없을 때도 같은 캐시 정책을 쓴다 — 슬러그가 실제로 없는 글은 하루에 한 번도 안 바뀌다 */
const headers = {
  "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
};

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const slug = (p.get("slug") ?? "").trim();
  if (!slug) return NextResponse.json(EMPTY, { headers });

  // 입력은 짧은 이름표(지역·분야)와 id 뿐이다 — 길이만 제한하고 조회 쪽에서 한 번 더 거른다
  const cut = (v: string | null, max = 40) => (v ?? "").trim().slice(0, max) || null;
  const category = cut(p.get("cat"));
  const region = cut(p.get("region"));
  const district = cut(p.get("district"));
  const id = (p.get("id") ?? "").trim().slice(0, 64);
  // 지금 글 제목 — 추천 점수의 핵심 키워드. 길이만 잘라 넘긴다(문장 해석은 lib/recommend.ts).
  const title = (p.get("title") ?? "").trim().slice(0, 120);
  // 지원 대상 문장 — 제목만으로 모자란 낱말(취약계층·한부모·청년)을 채운다 (2026-12-15)
  const target = (p.get("target") ?? "").trim().slice(0, 160);

  try {
    const given = {
      category,
      region,
      district,
      keywords: Array.from(new Set([...keywordsOf(title), ...keywordsOf(target).slice(0, 4)])),
    };
    // 브라우저(상세 페이지)는 늘 cat·region·title 을 붙여 부른다 — 그때는 DB 를 한 번 더 읽지 않는다.
    // 빠진 값이 있을 때만 글에서 읽어 채운다.
    const hasAll = !!(given.category && given.region && given.keywords.length);
    let source: Awaited<ReturnType<typeof findProgramSignals>> = null;
    if (!hasAll) {
      source = await findProgramSignals(slug.slice(0, 200));
      if (!source) return NextResponse.json(EMPTY, { headers }); // 없는 글(또는 읽기 실패) — 무관한 글로 채우지 않는다
    }
    const seed = seedFrom(given, source);
    if (!seed) return NextResponse.json(EMPTY, { headers });

    const [lists, changes] = await Promise.all([
      listDetailRelated({ slug: slug.slice(0, 200), ...seed, limit: 4 }),
      id ? listProgramChanges(id, 5) : Promise.resolve([]),
    ]);
    return NextResponse.json(
      { ...lists, changes },
      {
        // 같은 사업·같은 분야의 추천은 1시간이면 충분하다(2026-12-12: 600 → 3600). 방문자 한 명당 한 번만
        // 부르고 추천 재료(목록·지역 허브)도 하루 한 번만 바뀐다 — 캐시가 길면 상세를 열 때마다
        // Supabase 를 다시 읽는 일이 준다.
        headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" },
      }
    );
  } catch (err) {
    console.error("[api/post/related]", err);
    return NextResponse.json(EMPTY, { headers });
  }
}
