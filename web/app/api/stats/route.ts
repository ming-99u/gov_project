import { NextResponse } from "next/server";
import { fetchAirtable } from "@/lib/airtable";

export const runtime = "edge";

const CATEGORIES = ["출산", "육아", "청년", "주거", "창업", "기타복지"];

export async function GET() {
  // 전체 레코드 페이지네이션으로 수집 (Airtable max pageSize=100)
  const allRecords: { fields: Record<string, unknown> }[] = [];
  let nextOffset: string | undefined;
  do {
    const data = await fetchAirtable("지원사업", {
      filter: "OR({발행상태}='published',{발행상태}='draft')",
      fields: ["카테고리", "시도"],
      pageSize: 100,
      offset: nextOffset,
    });
    allRecords.push(...data.records);
    nextOffset = data.offset;
  } while (nextOffset);

  const total = allRecords.length;
  const byCategory: Record<string, number> = {};
  const byRegion: Record<string, number> = {};

  CATEGORIES.forEach((cat) => (byCategory[cat] = 0));

  allRecords.forEach((rec) => {
    const cat = rec.fields.카테고리 as string;
    if (cat && byCategory[cat] !== undefined) byCategory[cat]++;

    const sido = rec.fields.시도 as string;
    if (sido) byRegion[sido] = (byRegion[sido] ?? 0) + 1;
  });

  return NextResponse.json(
    { total, byCategory, byRegion },
    { headers: { "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=600" } }
  );
}
