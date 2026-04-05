import { NextResponse } from "next/server";
import { fetchAirtable } from "@/lib/airtable";

export const runtime = "edge";

export async function GET() {
  const siteUrl = process.env.NEXT_PUBLIC_URL || "https://bokji-alimi.com";

  // 전체 발행 포스트 슬러그 조회
  const data = await fetchAirtable("블로그포스트", {
    filter: "{발행상태}='published'",
    fields: ["슬러그", "발행일"],
    pageSize: 100,
  });

  const SIDO_LIST = [
    "서울", "경기", "부산", "인천", "대구", "광주", "대전",
    "울산", "세종", "강원", "충북", "충남", "전북", "전남",
    "경북", "경남", "제주",
  ];

  const staticPages: { url: string; priority: string; changefreq: string; lastmod?: string }[] = [
    { url: siteUrl, priority: "1.0", changefreq: "daily" },
    { url: `${siteUrl}/auth/login`, priority: "0.3", changefreq: "monthly" },
    { url: `${siteUrl}/auth/signup`, priority: "0.3", changefreq: "monthly" },
    ...SIDO_LIST.map((sido) => ({
      url: `${siteUrl}/region/${encodeURIComponent(sido)}`,
      priority: "0.7",
      changefreq: "weekly",
    })),
  ];

  const postPages = data.records.map((rec) => ({
    url: `${siteUrl}/post/${rec.fields.슬러그}`,
    priority: "0.8",
    changefreq: "weekly",
    lastmod: rec.fields.발행일 as string,
  }));

  const allPages = [...staticPages, ...postPages];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${allPages
  .map(
    (p) => `  <url>
    <loc>${p.url}</loc>
    <changefreq>${p.changefreq}</changefreq>
    <priority>${p.priority}</priority>
    ${p.lastmod ? `<lastmod>${p.lastmod}</lastmod>` : ""}
  </url>`
  )
  .join("\n")}
</urlset>`;

  return new NextResponse(xml, {
    headers: {
      "Content-Type": "application/xml",
      "Cache-Control": "s-maxage=21600, stale-while-revalidate",
    },
  });
}
