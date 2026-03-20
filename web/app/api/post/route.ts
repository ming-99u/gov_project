import { NextRequest, NextResponse } from "next/server";
import { fetchAirtable } from "@/lib/airtable";

export const runtime = "edge";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const slug = searchParams.get("slug");

  if (!slug) {
    return NextResponse.json({ error: "slug 파라미터 필요" }, { status: 400 });
  }

  try {
    // 1순위: 블로그포스트 테이블에서 조회
    const postData = await fetchAirtable("블로그포스트", {
      filter: `{슬러그}='${slug}'`,
      pageSize: 1,
    });

    if (postData.records.length) {
      return NextResponse.json(
        { record: postData.records[0].fields, source: "post" },
        { headers: { "Cache-Control": "s-maxage=600, stale-while-revalidate" } }
      );
    }
  } catch {
    // 블로그포스트 조회 실패 시 폴백으로 계속 진행
  }

  let programData;
  try {
    // 2순위 (폴백): 지원사업 테이블에서 직접 조회
    programData = await fetchAirtable("지원사업", {
      filter: `AND({슬러그}='${slug}',OR({발행상태}='published',{발행상태}='draft'))`,
      pageSize: 1,
    });
  } catch (err) {
    return NextResponse.json({ error: "데이터를 불러올 수 없습니다" }, { status: 500 });
  }

  if (!programData.records.length) {
    return NextResponse.json({ error: "콘텐츠를 찾을 수 없습니다" }, { status: 404 });
  }

  // 지원사업 데이터를 블로그포스트 형식으로 맞춰서 반환
  const f = programData.records[0].fields as Record<string, unknown>;
  return NextResponse.json(
    {
      record: {
        제목: f.사업명,
        슬러그: f.슬러그,
        카테고리: f.카테고리,
        지원금액: f.지원금액,
        지원대상: f.지원대상,
        신청방법: f.신청방법,
        마감일: f.마감일,
        공식URL: f.공식URL,
        시도: f.시도,
        시군구: f.시군구,
        메타설명: `${f.지원대상} 대상 ${f.사업명} 지원사업 안내`,
        본문_HTML: (f.본문HTML as string) || null,
      },
      source: "program",
    },
    { headers: { "Cache-Control": "s-maxage=300, stale-while-revalidate" } }
  );
}
