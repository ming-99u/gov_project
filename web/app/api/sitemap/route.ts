import { NextResponse } from "next/server";
import { countProgramsByDistrict, listPublishedPosts, listSitemapPrograms } from "@/lib/db";
import { isThinListing } from "@/lib/ad-policy";
import { normalizeSido } from "@/lib/regions";
import { SITE_URL, SIDO_LIST, CATEGORY_PAGES, TRUST_PAGES, CALCULATOR_SLUGS } from "@/lib/site";
import { getProgramStats } from "@/lib/stats";

// /sitemap.xml → 이 라우트 (vercel.json rewrites)
export const runtime = "edge";

type Entry = { url: string; priority: string; changefreq: string; lastmod?: string };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const isoDate = (s?: string | null) => (s ? s.slice(0, 10) : undefined);

export async function GET() {
  const [programs, posts, stats, districts] = await Promise.all([
    listSitemapPrograms().catch(() => []),
    listPublishedPosts().catch(() => []),
    getProgramStats().catch(() => null),
    countProgramsByDistrict().catch(() => ({} as Record<string, Record<string, number>>)),
  ]);

  // 시·군·구 허브 — 페이지(hubIsThin)와 같은 기준: 전용 0건이거나 전용+시도 전체 < MIN_LISTING_ITEMS 면 noindex 라 넣지 않는다
  const sigunguHubs: Entry[] = SIDO_LIST.flatMap((sido) => {
    const counts = districts[normalizeSido(sido) ?? sido] ?? {};
    return Object.entries(counts)
      .filter(([name, n]) => name && n > 0 && !isThinListing(n + (counts[""] ?? 0)))
      .map(([name]) => ({
        url: `${SITE_URL}/region/${encodeURIComponent(sido)}/${encodeURIComponent(name)}`,
        priority: "0.6",
        changefreq: "daily",
      }));
  });

  const staticPages: Entry[] = [
    { url: SITE_URL, priority: "1.0", changefreq: "daily" },
    { url: `${SITE_URL}/calculator`, priority: "0.6", changefreq: "monthly" },
    { url: `${SITE_URL}/latest`, priority: "0.7", changefreq: "daily" },
    { url: `${SITE_URL}/glossary`, priority: "0.5", changefreq: "monthly" },
    // 계산기 각각 — "실업급여 계산기 2026" 같은 검색어의 입구
    ...CALCULATOR_SLUGS.map((slug) => ({ url: `${SITE_URL}/calculator/${slug}`, priority: "0.8", changefreq: "monthly" })),
    // 소개·문의·약관·개인정보처리방침 — 운영 주체를 확인할 수 있게
    ...TRUST_PAGES.map((p) => ({ url: `${SITE_URL}${p.href}`, priority: "0.3", changefreq: "yearly" })),
    // 분야·시도 페이지는 건수가 MIN_LISTING_ITEMS 미만이면 noindex 라 사이트맵에도 넣지 않는다 (페이지와 같은 기준)
    ...CATEGORY_PAGES.filter((c) => !stats || !isThinListing(stats.byCategory[c.category] ?? 0)).map((c) => ({
      url: `${SITE_URL}/category/${c.slug}`,
      priority: "0.8",
      changefreq: "daily",
    })),
    ...SIDO_LIST.filter((sido) => {
      const counts = districts[normalizeSido(sido) ?? sido];
      if (!counts) return !stats; // 집계 실패 때만 포함
      return !isThinListing(Object.values(counts).reduce((a, b) => a + b, 0));
    }).map((sido) => ({
      url: `${SITE_URL}/region/${encodeURIComponent(sido)}`,
      priority: "0.7",
      changefreq: "daily",
    })),
  ];

  // 지원사업 상세 — 검색 유입의 핵심
  const seen = new Set<string>();
  const detailPages: Entry[] = [];
  for (const p of [...programs, ...posts.map((b) => ({ slug: b.slug, lastmod: b.published_at }))]) {
    if (!p.slug || seen.has(p.slug)) continue;
    seen.add(p.slug);
    detailPages.push({
      url: `${SITE_URL}/post/${encodeURIComponent(p.slug)}`,
      priority: "0.8",
      changefreq: "weekly",
      lastmod: isoDate(p.lastmod),
    });
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...staticPages, ...sigunguHubs, ...detailPages]
  .map(
    (p) =>
      `  <url><loc>${esc(p.url)}</loc>${p.lastmod ? `<lastmod>${p.lastmod}</lastmod>` : ""}<changefreq>${p.changefreq}</changefreq><priority>${p.priority}</priority></url>`
  )
  .join("\n")}
</urlset>`;

  return new NextResponse(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
