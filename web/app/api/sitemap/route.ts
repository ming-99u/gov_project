import { NextResponse } from "next/server";
import { countProgramsByDistrict, listProgramsByCategory, listPublishedPosts, listSitemapPrograms } from "@/lib/db";
import { isThinListing, MIN_LISTING_ITEMS } from "@/lib/ad-policy";
import { RULES_CHECKED_AT } from "@/lib/calc-rules";
import { loadGuides } from "@/lib/guides";
import { loadCompares } from "@/lib/compares";
import { normalizeSido } from "@/lib/regions";
import { SITE_URL, SIDO_LIST, CATEGORY_PAGES, TRUST_PAGES, CALCULATOR_SLUGS } from "@/lib/site";

// /sitemap.xml → 이 라우트 (vercel.json rewrites)
export const runtime = "edge";
// 요청마다 만든다 — 2026-11-11 운영에서 /sitemap.xml 이 며칠 전 판(글 8건)을 계속 돌려줬다(/api/sitemap 은 38건).
// 정적으로 굳거나 CDN 이 낡은 판을 재사용하지 않게 하고, DB 조회는 publicDb 의 5분 캐시에 맡긴다.
export const dynamic = "force-dynamic";

type Entry = { url: string; priority: string; changefreq: string; lastmod?: string };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const isoDate = (s?: string | null) => (s ? s.slice(0, 10) : undefined);

export async function GET() {
  // 분류 건수는 분류 페이지(generateMetadata 의 noindex 판단)와 똑같은 함수·캐시로 센다.
  // 예전엔 통계 RPC(1시간 캐시)로 세서 페이지의 noindex 와 어긋났고, 통계 실패 시 전부 넣었다 → 이제 실패하면 뺀다.
  // 가이드·비교는 DB(curated_pages) 우선 — 새 페이지가 생기면 사이트맵에도 자동으로 들어간다
  const [guides, compares] = await Promise.all([loadGuides(), loadCompares()]);
  const [programs, posts, districts, categoryCounts] = await Promise.all([
    listSitemapPrograms().catch(() => []),
    listPublishedPosts().catch(() => []),
    countProgramsByDistrict().catch(() => ({} as Record<string, Record<string, number>>)),
    Promise.all(
      CATEGORY_PAGES.map((c) => listProgramsByCategory(c.category, MIN_LISTING_ITEMS).then((r) => [c.slug, r.length] as const).catch(() => [c.slug, 0] as const))
    ).then((pairs) => Object.fromEntries(pairs) as Record<string, number>),
  ]);
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // 목록 페이지는 매일 바뀐다 (KST)

  // 시·군·구 허브 — 페이지(hubIsThin)와 같은 기준: 전용 0건이거나 전용+시도 전체 < MIN_LISTING_ITEMS 면 noindex 라 넣지 않는다
  const sigunguHubs: Entry[] = SIDO_LIST.flatMap((sido) => {
    const counts = districts[normalizeSido(sido) ?? sido] ?? {};
    return Object.entries(counts)
      .filter(([name, n]) => name && n > 0 && !isThinListing(n + (counts[""] ?? 0)))
      .map(([name]) => ({
        url: `${SITE_URL}/region/${encodeURIComponent(sido)}/${encodeURIComponent(name)}`,
        priority: "0.6",
        changefreq: "daily",
        lastmod: today,
      }));
  });

  const staticPages: Entry[] = [
    { url: SITE_URL, priority: "1.0", changefreq: "daily", lastmod: today },
    { url: `${SITE_URL}/calculator`, priority: "0.6", changefreq: "monthly", lastmod: RULES_CHECKED_AT },
    { url: `${SITE_URL}/latest`, priority: "0.7", changefreq: "daily", lastmod: today },
    { url: `${SITE_URL}/glossary`, priority: "0.5", changefreq: "monthly", lastmod: RULES_CHECKED_AT },
    // 상황별 가이드·제도 비교 — 검색 유입을 노리는 롱테일 랜딩
    { url: `${SITE_URL}/guide`, priority: "0.7", changefreq: "weekly", lastmod: today },
    { url: `${SITE_URL}/compare`, priority: "0.7", changefreq: "weekly", lastmod: today },
    ...guides.map((g) => ({ url: `${SITE_URL}/guide/${g.slug}`, priority: "0.8", changefreq: "monthly", lastmod: g.updatedAt || today })),
    ...compares.map((c) => ({ url: `${SITE_URL}/compare/${c.slug}`, priority: "0.8", changefreq: "monthly", lastmod: c.updatedAt || today })),
    // 계산기 각각 — "실업급여 계산기 2026" 같은 검색어의 입구. 수정일은 법정 기준 확인일
    ...CALCULATOR_SLUGS.map((slug) => ({ url: `${SITE_URL}/calculator/${slug}`, priority: "0.8", changefreq: "monthly", lastmod: RULES_CHECKED_AT })),
    // 소개·문의·약관·개인정보처리방침 — 운영 주체를 확인할 수 있게
    ...TRUST_PAGES.map((p) => ({ url: `${SITE_URL}${p.href}`, priority: "0.3", changefreq: "yearly" })),
    // 분야·시도 페이지는 건수가 MIN_LISTING_ITEMS 미만이면 noindex 라 사이트맵에도 넣지 않는다 (페이지와 같은 기준)
    ...CATEGORY_PAGES.filter((c) => !isThinListing(categoryCounts[c.slug] ?? 0)).map((c) => ({
      url: `${SITE_URL}/category/${c.slug}`,
      priority: "0.8",
      changefreq: "daily",
      lastmod: today,
    })),
    ...SIDO_LIST.filter((sido) => {
      const counts = districts[normalizeSido(sido) ?? sido];
      if (!counts) return false; // 집계가 없으면(실패 포함) 넣지 않는다 — 색인 요청과 noindex 가 엇갈리지 않게
      return !isThinListing(Object.values(counts).reduce((a, b) => a + b, 0));
    }).map((sido) => ({
      url: `${SITE_URL}/region/${encodeURIComponent(sido)}`,
      priority: "0.7",
      changefreq: "daily",
      lastmod: today,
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
      "Cache-Control": "public, max-age=0, s-maxage=300",
    },
  });
}
