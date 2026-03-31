import { NextResponse } from "next/server";
import { fetchAirtable } from "@/lib/airtable";

export const runtime = "edge";

const CATEGORIES = ["출산", "육아", "청년", "주거", "창업", "기타복지"];
const REGIONS = ["서울", "경기", "부산", "인천", "대구", "대전", "광주", "제주"];

export async function GET() {
  const siteUrl = process.env.NEXT_PUBLIC_URL || "https://bokji-alimi.com";
  const today = new Date().toISOString().split("T")[0];

  // 발행된 블로그포스트 슬러그 조회
  let postRecords: Array<{ fields: { 슬러그?: string; 발행일?: string } }> = [];
  try {
    const data = await fetchAirtable("블로그포스트", {
      filter: "{발행상태}='published'",
      fields: ["슬러그", "발행일"],
      pageSize: 100,
    });
    postRecords = data.records;
  } catch {
    // Airtable 오류 시 정적 페이지만 포함
  }

  // 발행된 지원사업 슬러그 조회
  let programRecords: Array<{ fields: { 슬러그?: string; 발행일?: string } }> = [];
  try {
    const data = await fetchAirtable("지원사업", {
      filter: "{발행상태}='published'",
      fields: ["슬러그", "발행일"],
      pageSize: 100,
    });
    programRecords = data.records;
  } catch {
    // Airtable 오류 시 무시
  }

  const staticPages = [
    { url: siteUrl,                 priority: "1.0", changefreq: "daily",   lastmod: today },
    { url: `${siteUrl}/calculator`, priority: "0.9", changefreq: "monthly", lastmod: today },
  ];

  const categoryPages = CATEGORIES.map((cat) => ({
    url: `${siteUrl}/?cat=${encodeURIComponent(cat)}&all=1`,
    priority: "0.7",
    changefreq: "daily",
    lastmod: today,
  }));

  const regionPages = REGIONS.map((region) => ({
    url: `${siteUrl}/?region=${encodeURIComponent(region)}`,
    priority: "0.6",
    changefreq: "weekly",
    lastmod: today,
  }));

  const postPages = postRecords
    .filter((rec) => rec.fields.슬러그)
    .map((rec) => ({
      url: `${siteUrl}/post/${rec.fields.슬러그}`,
      priority: "0.8",
      changefreq: "weekly",
      lastmod: rec.fields.발행일 || today,
    }));

  const programPages = programRecords
    .filter((rec) => rec.fields.슬러그)
    .map((rec) => ({
      url: `${siteUrl}/post/${rec.fields.슬러그}`,
      priority: "0.8",
      changefreq: "weekly",
      lastmod: rec.fields.발행일 || today,
    }));

  // URL 중복 제거 (블로그포스트와 지원사업 슬러그 겹칠 경우)
  const seen = new Set<string>();
  const allPages = [
    ...staticPages,
    ...categoryPages,
    ...regionPages,
    ...postPages,
    ...programPages,
  ].filter((p) => {
    if (seen.has(p.url)) return false;
    seen.add(p.url);
    return true;
  });

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${allPages
  .map(
    (p) => `  <url>
    <loc>${p.url}</loc>
    <changefreq>${p.changefreq}</changefreq>
    <priority>${p.priority}</priority>
    <lastmod>${p.lastmod}</lastmod>
  </url>`
  )
  .join("\n")}
</urlset>`;

  return new NextResponse(xml, {
    headers: {
      "Content-Type": "application/xml; charset=UTF-8",
      "Cache-Control": "s-maxage=21600, stale-while-revalidate=86400",
    },
  });
}
