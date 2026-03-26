import { NextResponse } from "next/server";
import { fetchAirtable } from "@/lib/airtable";

export const runtime = "edge";

const CATEGORIES = ["출산", "육아", "청년", "주거", "창업", "기타복지"];

/** Airtable 시도 필드 값 → REGIONS.filter 값으로 정규화 */
const SIDO_NORMALIZE: Record<string, string> = {
  // 특별시·광역시
  "서울특별시": "서울",
  "인천광역시": "인천",
  "대전광역시": "대전",
  "대구광역시": "대구",
  "울산광역시": "울산",
  "부산광역시": "부산",
  "광주광역시": "광주",
  // 도
  "경기도": "경기",
  "강원도": "강원",
  "강원특별자치도": "강원",
  "충청북도": "충북",
  "충청남도": "충남",
  "경상북도": "경북",
  "경상남도": "경남",
  "전라북도": "전북",
  "전북특별자치도": "전북",
  "전라남도": "전남",
  "제주특별자치도": "제주도",
  // 특별자치시
  "세종특별자치시": "세종",
};

const VALID_REGIONS = new Set([
  "서울","인천","경기","강원","충북","충남","세종","대전",
  "경북","대구","울산","부산","경남","전북","광주","전남","제주도",
]);

function normalizeSido(raw: string): string | null {
  const normalized = SIDO_NORMALIZE[raw] ?? raw;
  return VALID_REGIONS.has(normalized) ? normalized : null;
}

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
  // 카테고리별 지역 카운트 (지도 버블이 카테고리 필터를 반영하도록)
  const byRegionByCategory: Record<string, Record<string, number>> = {};

  CATEGORIES.forEach((cat) => {
    byCategory[cat] = 0;
    byRegionByCategory[cat] = {};
  });

  allRecords.forEach((rec) => {
    const cat  = rec.fields.카테고리 as string;
    const rawSido = rec.fields.시도 as string;
    const sido = rawSido ? normalizeSido(rawSido) : null;

    if (cat && byCategory[cat] !== undefined) byCategory[cat]++;
    if (sido) byRegion[sido] = (byRegion[sido] ?? 0) + 1;

    // 카테고리 × 지역 교차 집계
    if (cat && sido && byRegionByCategory[cat] !== undefined) {
      byRegionByCategory[cat][sido] = (byRegionByCategory[cat][sido] ?? 0) + 1;
    }
  });

  return NextResponse.json(
    { total, byCategory, byRegion, byRegionByCategory },
    { headers: { "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=600" } }
  );
}
