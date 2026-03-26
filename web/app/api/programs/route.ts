import { NextRequest, NextResponse } from "next/server";
import { fetchAirtable, escapeAirtableString } from "@/lib/airtable";
import { CATEGORIES } from "@/lib/constants";

/** 약칭 → [약칭, 정식명] — Airtable 데이터 표기 혼용 대응 */
const SIDO_ALIASES: Record<string, string[]> = {
  서울:  ["서울", "서울특별시"],
  인천:  ["인천", "인천광역시"],
  경기:  ["경기", "경기도"],
  강원:  ["강원", "강원도", "강원특별자치도"],
  충북:  ["충북", "충청북도"],
  충남:  ["충남", "충청남도"],
  세종:  ["세종", "세종특별자치시"],
  대전:  ["대전", "대전광역시"],
  경북:  ["경북", "경상북도"],
  대구:  ["대구", "대구광역시"],
  울산:  ["울산", "울산광역시"],
  부산:  ["부산", "부산광역시"],
  경남:  ["경남", "경상남도"],
  전북:  ["전북", "전라북도", "전북특별자치도"],
  광주:  ["광주", "광주광역시"],
  전남:  ["전남", "전라남도"],
  제주도: ["제주도", "제주특별자치도"],
};

export const runtime = "edge";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const cat = searchParams.get("cat") || "전체";
  const q = searchParams.get("q") || "";
  const region = searchParams.get("region") || "";
  const sigungu = searchParams.get("sigungu") || "";
  const sort = searchParams.get("sort") || "latest";
  const pageSize = Math.min(parseInt(searchParams.get("pageSize") || "30"), 100);
  const offset = searchParams.get("offset") || "";

  // 카테고리·지역 허용 목록 검증 (인젝션 방지)
  const validCat = cat !== "전체" && (CATEGORIES as readonly string[]).includes(cat) ? cat : null;
  const validRegion = region && SIDO_ALIASES[region] ? region : null;

  // Airtable 필터 수식 조립 (published + draft 모두 표시)
  const statusFilter = "OR({발행상태}='published',{발행상태}='draft')";
  const conditions: string[] = [statusFilter];
  if (validCat) conditions.push(`{카테고리}='${escapeAirtableString(validCat)}'`);
  if (validRegion) {
    const aliases = SIDO_ALIASES[validRegion];
    conditions.push(
      aliases.length === 1
        ? `{시도}='${escapeAirtableString(aliases[0])}'`
        : `OR(${aliases.map((a) => `{시도}='${escapeAirtableString(a)}'`).join(",")})`
    );
  }
  if (sigungu) conditions.push(`{시군구}='${escapeAirtableString(sigungu)}'`);
  if (q) {
    const escapedQ = escapeAirtableString(q);
    conditions.push(`OR(FIND('${escapedQ}',{사업명}),FIND('${escapedQ}',{지원대상}))`);
  }
  const filter =
    conditions.length > 1 ? `AND(${conditions.join(",")})` : conditions[0];

  // 정렬 매핑 (마감일은 텍스트 필드이므로 이름/최신 순만 지원)
  const sortMap: Record<string, { field: string; dir: "asc" | "desc" } | null> = {
    latest: null,
    deadline: null,
    name: { field: "사업명", dir: "asc" },
  };
  const s = sortMap[sort] ?? null;

  const data = await fetchAirtable("지원사업", {
    filter,
    pageSize,
    offset: offset || undefined,
    ...(s ? { sort: s.field, sortDir: s.dir } : {}),
    fields: [
      "사업명",
      "카테고리",
      "지원대상",
      "지원금액",
      "신청방법",
      "마감일",
      "공식URL",
      "슬러그",
      "시도",
      "시군구",
    ],
  });

  return NextResponse.json(data, {
    headers: {
      "Cache-Control": "s-maxage=300, stale-while-revalidate",
    },
  });
}
