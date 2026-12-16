/**
 * 글 하나를 JSON 으로 — `/api/post?slug=…` 와 `/api/post/{slug}` 가 같은 응답을 쓴다.
 *
 * 2026-12-16 점검: 쿼리형만 있어서 `/api/post/{슬러그}` 로 부르는 에이전트는 404 를 받았다
 * (REST 모양이 자연스러운 쪽이 경로형이다). 응답 모양·캐시 머리글은 예전 그대로 두고
 * 경로형만 같은 함수를 타게 한다.
 */
import { NextResponse } from "next/server";
import { findPostBySlug, findProgramBySlug } from "@/lib/db";

const POST_CACHE = "public, max-age=60, s-maxage=3600, stale-while-revalidate=86400";
const PROGRAM_CACHE = "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400";

export async function postResponse(slug: string | null | undefined): Promise<NextResponse> {
  const key = (slug ?? "").trim();
  if (!key) {
    return NextResponse.json({ error: "slug 파라미터 필요" }, { status: 400 });
  }

  // 1순위: blog_posts
  try {
    const post = await findPostBySlug(key);
    if (post) {
      return NextResponse.json(
        {
          record: {
            제목: post.title,
            슬러그: post.slug,
            카테고리: post.category,
            지원금액: post.amount,
            지원대상: post.target,
            공식URL: post.url,
            메타설명: post.meta_description,
            본문_HTML: post.content_html,
            발행일: post.published_at,
          },
          source: "post",
        },
        { headers: { "Cache-Control": POST_CACHE } }
      );
    }
  } catch (err) {
    console.error("[api/post] blog_posts 조회 실패:", err);
    // 폴백으로 계속 진행
  }

  // 2순위(폴백): programs 원본
  try {
    const program = await findProgramBySlug(key);
    if (!program) {
      return NextResponse.json({ error: "콘텐츠를 찾을 수 없습니다" }, { status: 404 });
    }

    return NextResponse.json(
      {
        record: {
          제목: program.name,
          슬러그: program.slug,
          카테고리: program.category,
          지원금액: program.amount,
          지원대상: program.target,
          신청방법: program.apply_method,
          마감일: program.deadline,
          공식URL: program.url,
          시도: program.region,
          시군구: program.district,
          메타설명: `${program.target ?? ""} 대상 ${program.name} 지원사업 안내`,
          본문_HTML: program.content_html || null,
        },
        source: "program",
      },
      { headers: { "Cache-Control": PROGRAM_CACHE } }
    );
  } catch (err) {
    console.error("[api/post] programs 조회 실패:", err);
    return NextResponse.json({ error: "데이터를 불러올 수 없습니다" }, { status: 500 });
  }
}
