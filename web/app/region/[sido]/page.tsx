import { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import ProgramCard from "@/components/ProgramCard";
import AdSlot from "@/components/AdSlot";
import RegionCategoryTabs from "@/components/RegionCategoryTabs";
import { fetchAirtable } from "@/lib/airtable";
import { CATEGORIES } from "@/lib/constants";

export const revalidate = 3600;

const SIDO_LIST = [
  "서울", "경기", "부산", "인천", "대구", "광주", "대전",
  "울산", "세종", "강원", "충북", "충남", "전북", "전남",
  "경북", "경남", "제주",
];

export function generateStaticParams() {
  return SIDO_LIST.map((sido) => ({ sido: encodeURIComponent(sido) }));
}

export async function generateMetadata({
  params,
}: {
  params: { sido: string };
}): Promise<Metadata> {
  const sido = decodeURIComponent(params.sido);
  if (!SIDO_LIST.includes(sido)) return { title: "페이지를 찾을 수 없습니다" };
  const siteUrl = process.env.NEXT_PUBLIC_URL || "https://bokji-alimi.com";
  const title = `${sido} 정부지원사업 한눈에 | 복지알리미`;
  const description = `${sido} 지역 출산·육아·청년·주거·창업 정부지원사업을 한눈에 확인하세요. 신청 방법과 지원금액까지 쉽게 정리했습니다.`;
  return {
    title,
    description,
    keywords: [`${sido} 지원사업`, `${sido} 복지`, `${sido} 지원금`, `${sido} 정부지원`, `${sido} 보조금`],
    openGraph: {
      title,
      description,
      url: `${siteUrl}/region/${sido}`,
      siteName: "복지알리미",
      images: [{ url: `${siteUrl}/og-default.png`, width: 1200, height: 630 }],
    },
    alternates: { canonical: `${siteUrl}/region/${sido}` },
  };
}

export default async function RegionPage({
  params,
  searchParams,
}: {
  params: { sido: string };
  searchParams: { cat?: string };
}) {
  const sido = decodeURIComponent(params.sido);
  if (!SIDO_LIST.includes(sido)) notFound();

  const activeCat = searchParams.cat && (CATEGORIES as readonly string[]).includes(searchParams.cat)
    ? searchParams.cat
    : "전체";

  const filterFormula = activeCat === "전체"
    ? `AND({시도}='${sido}',{발행상태}='published')`
    : `AND({시도}='${sido}',{카테고리}='${activeCat}',{발행상태}='published')`;

  const data = await fetchAirtable("지원사업", {
    filter: filterFormula,
    fields: ["사업명", "카테고리", "지원대상", "지원금액", "마감일", "슬러그", "시도", "시군구"],
    pageSize: 50,
    sort: "마감일",
    sortDir: "asc",
  });

  const programs = data.records;

  // 카테고리별 건수 (전체 조회 후 집계)
  const countData = await fetchAirtable("지원사업", {
    filter: `AND({시도}='${sido}',{발행상태}='published')`,
    fields: ["카테고리"],
    pageSize: 100,
  });
  const counts = countData.records.reduce<Record<string, number>>((acc, rec) => {
    const cat = rec.fields.카테고리 as string;
    if (cat) acc[cat] = (acc[cat] || 0) + 1;
    return acc;
  }, {});

  const otherRegions = SIDO_LIST.filter((s) => s !== sido);

  return (
    <div className="min-h-screen bg-[#FAF8F5]">
      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* 헤더 */}
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-2">
            <Link href="/" className="text-sm text-stone-400 hover:text-stone-600 transition-colors">
              ← 전체 지원사업
            </Link>
          </div>
          <h1 className="text-2xl font-bold text-stone-900" style={{ letterSpacing: "-0.03em" }}>
            {sido} 지역 지원사업
          </h1>
          <p className="text-sm text-stone-500 mt-1">
            {sido} 지역에서 신청 가능한 정부지원사업을 한눈에 확인하세요
          </p>
        </div>

        {/* 카테고리 탭 */}
        <div className="mb-6">
          <RegionCategoryTabs activeCat={activeCat} counts={counts} />
        </div>

        {/* 결과 수 */}
        <p className="text-xs text-stone-400 mb-4">
          {activeCat === "전체" ? `${sido} 전체` : `${sido} · ${activeCat}`} {programs.length}건
        </p>

        {/* 카드 그리드 */}
        {programs.length === 0 ? (
          <div className="text-center py-20 text-stone-400">
            <p className="text-sm">해당 조건의 지원사업이 없습니다.</p>
            <Link href={`/region/${encodeURIComponent(sido)}`} className="text-xs mt-2 inline-block underline">
              전체 보기
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {programs.map((rec, i) => (
              <>
                <ProgramCard key={rec.id} data={rec as Parameters<typeof ProgramCard>[0]["data"]} />
                {/* 모바일: 4번째마다, 데스크탑: 9번째마다 광고 */}
                {(i + 1) % 9 === 0 && (
                  <div key={`ad-${i}`} className="col-span-full">
                    <AdSlot slot="grid" />
                  </div>
                )}
              </>
            ))}
          </div>
        )}

        {/* 다른 지역 링크 */}
        <div className="mt-12 pt-8 border-t border-[#F0EBE3]">
          <h2 className="text-sm font-semibold text-stone-500 mb-3">다른 지역 지원사업 보기</h2>
          <div className="flex flex-wrap gap-2">
            {otherRegions.map((region) => (
              <Link
                key={region}
                href={`/region/${encodeURIComponent(region)}`}
                className="text-xs px-3 py-1.5 rounded-full border border-[#F0EBE3] text-stone-500 hover:border-stone-300 hover:text-stone-700 transition-colors bg-white"
              >
                {region}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
