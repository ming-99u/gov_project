import { NextResponse } from "next/server";
import { listPublishedPosts } from "@/lib/db";

export const runtime = "edge";

export async function GET() {
  const siteUrl = process.env.NEXT_PUBLIC_URL || "https://bokji-alimi.com";
  const posts = await listPublishedPosts();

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

  const postPages = posts
    .filter((p) => p.slug)
    .map((p) => ({
      url: `${siteUrl}/post/${p.slug}`,
      priority: "0.8",
      changefreq: "weekly",
      lastmod: p.published_at ?? undefined,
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
