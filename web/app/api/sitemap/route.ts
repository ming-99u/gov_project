import { NextResponse } from "next/server";
import { countProgramsByDistrict, countProgramsByRegionCategory, countVisibleProgramsByCategory, listPublishedPosts, listSitemapPrograms } from "@/lib/db";
import { isThinListing } from "@/lib/ad-policy";
import { RULES_CHECKED_AT, latestVerifiedAt, pickVerifiedAt } from "@/lib/calc-rules";
import { loadCalcVerifiedDates } from "@/lib/calc-config";
import { CALC_GUIDES } from "@/lib/calc-guides";
import { loadGuides } from "@/lib/guides";
import { loadCompares } from "@/lib/compares";
import { REGIONAL_HUBS } from "@/lib/compare-hubs";
import { normalizeSido } from "@/lib/regions";
import { SITUATIONS, summaryHref, summaryIndexable } from "@/lib/summary-hubs";
import { SITE_URL, SIDO_LIST, CATEGORY_PAGES, TRUST_PAGES, CALCULATOR_SLUGS } from "@/lib/site";

// /sitemap.xml → 이 라우트 (next.config.js rewrites)
//
// 2026-11-25 이전에는 `force-dynamic` 이라 크롤러가 부를 때마다 DB 를 여러 번 읽어(사업 행·지역 집계·분야
// 건수) XML 을 새로 만들었다. 그 작업이 Workers 무료 플랜 CPU 10ms 를 넘겨 `/sitemap.xml` 이
// 503(error code: 1102)로 끊겼다. 2026-12-03 부터는 배포 때 한 번 만들고 그대로 보낸다 —
// 15분 ISR 은 재생성이 요청 안에서 일어나다 죽으면 이 라우트가 500 으로 굳었다(docs/isr-cache.md).
// 새 글은 매일 06:10 수집 뒤 재배포에서 사이트맵에 들어간다.
export const revalidate = false;

type Entry = { url: string; priority: string; changefreq: string; lastmod?: string };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const isoDate = (s?: string | null) => (s ? s.slice(0, 10) : undefined);

export async function GET() {
  // 분류 건수는 분류 페이지(generateMetadata 의 noindex 판단)와 똑같은 함수·캐시로 센다.
  // 예전엔 통계 RPC(1시간 캐시)로 세서 페이지의 noindex 와 어긋났고, 통계 실패 시 전부 넣었다 → 이제 실패하면 뺀다.
  // 가이드·비교는 DB(curated_pages) 우선 — 새 페이지가 생기면 사이트맵에도 자동으로 들어간다
  const [guides, compares, calcVerified] = await Promise.all([loadGuides(), loadCompares(), loadCalcVerifiedDates()]);
  // 분야별 건수는 행을 받지 않고 head count 로 센다 — 예전에는 분야마다 목록(최대 5건+후기 수)을 받아 길이만 봤다.
  const [programs, posts, districts] = await Promise.all([
    listSitemapPrograms().catch(() => []),
    listPublishedPosts().catch(() => []),
    countProgramsByDistrict().catch(() => ({} as Record<string, Record<string, number>>)),
  ]);
  // 지역×상황 총정리(/summary/서울-출산) — 페이지와 같은 기준(summaryIndexable)만 넣는다
  const regionCategory = await countProgramsByRegionCategory().catch(
    () => ({} as Record<string, Record<string, number>>)
  );
  const categoryCounts = Object.fromEntries(
    await Promise.all(
      CATEGORY_PAGES.map((c) =>
        countVisibleProgramsByCategory(c.category)
          .then((n) => [c.slug, n] as const)
          .catch(() => [c.slug, 0] as const)
      )
    )
  ) as Record<string, number>;
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // 목록 페이지는 매일 바뀐다 (KST)
  // 계산기 허브의 수정일 — 계산기 중 가장 최근에 법정 기준을 확인한 날
  const calcLatest = latestVerifiedAt(
    Object.values(CALC_GUIDES).map((g) => pickVerifiedAt(calcVerified[g.slug], g.slug, g.checkedAt))
  );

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
    { url: `${SITE_URL}/calculator`, priority: "0.6", changefreq: "monthly", lastmod: calcLatest },
    { url: `${SITE_URL}/latest`, priority: "0.7", changefreq: "daily", lastmod: today },
    // 연말에 다음 해 기준으로 자동 전환되는 허브 (lib/next-year.ts)
    { url: `${SITE_URL}/next-year`, priority: "0.8", changefreq: "weekly", lastmod: today },
    // 지금 신청 가능한 지원 모음 — 검색 유입을 한 번에 넓게 받는 허브 (2026-12-03)
    { url: `${SITE_URL}/open`, priority: "0.9", changefreq: "daily", lastmod: today },
    // 후기·꿀팁 게시판 — 색인 대상인데 사이트맵에 빠져 있었다(검색 유입 입구)
    { url: `${SITE_URL}/community`, priority: "0.5", changefreq: "daily", lastmod: today },
    { url: `${SITE_URL}/glossary`, priority: "0.5", changefreq: "monthly", lastmod: RULES_CHECKED_AT },
    // 상황별 가이드·제도 비교 — 검색 유입을 노리는 롱테일 랜딩
    { url: `${SITE_URL}/guide`, priority: "0.7", changefreq: "weekly", lastmod: today },
    { url: `${SITE_URL}/compare`, priority: "0.7", changefreq: "weekly", lastmod: today },
    // 지역별 비교 허브 — 참전위로금·장학금·출산축하금을 지역별로 모은 표 (2026-12-04)
    ...REGIONAL_HUBS.map((h) => ({ url: `${SITE_URL}/compare/regional/${h.slug}`, priority: "0.7", changefreq: "weekly", lastmod: today })),
    ...guides.map((g) => ({ url: `${SITE_URL}/guide/${g.slug}`, priority: "0.8", changefreq: "monthly", lastmod: g.updatedAt || today })),
    ...compares.map((c) => ({ url: `${SITE_URL}/compare/${c.slug}`, priority: "0.8", changefreq: "monthly", lastmod: c.updatedAt || today })),
    // 계산기 각각 — "실업급여 계산기 2026" 같은 검색어의 입구. 수정일은 그 계산기의 법정 기준 확인일(DB verified_at)
    ...CALCULATOR_SLUGS.map((slug) => ({
      url: `${SITE_URL}/calculator/${slug}`,
      priority: "0.8",
      changefreq: "monthly",
      lastmod: pickVerifiedAt(calcVerified[slug], slug, CALC_GUIDES[slug]?.checkedAt),
    })),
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
    // 지역×상황 총정리 (2026-12-17) — 색인 규칙은 페이지와 같은 함수(isThinListing)로 판정한다
    ...(Object.keys(regionCategory).length
      ? [{ url: `${SITE_URL}/summary`, priority: "0.8", changefreq: "weekly", lastmod: today }]
      : []),
    ...SIDO_LIST.flatMap((sido) =>
      SITUATIONS.filter((situation) =>
        summaryIndexable(
          regionCategory[sido]?.[situation.category] ?? 0,
          regionCategory["전국"]?.[situation.category] ?? 0
        )
      ).map((situation) => ({
        url: `${SITE_URL}${summaryHref(sido, situation.key)}`,
        priority: "0.7",
        changefreq: "weekly",
        lastmod: today,
      }))
    ),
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
      // 만들어 둔 판은 1시간 동안 그대로, 그 뒤에는 조금 낡은 판을 먼저 보내고 새로 만든다.
      // 2026-12-12: 15분(900) → 1시간. 새 글은 하루 한 번(06:10 수집 뒤 재배포)만 들어오므로
      // 크롤러가 같은 사이트맵을 다시 가져갈 이유가 없다 — 재생성이 잦을수록 Workers 호출과
      // (캐시가 빗나갔을 때) Supabase 재조회가 늘어난다.
      // 참고: OpenNext 는 캐시 HIT 응답에서 남은 시간을 다시 계산해 `s-maxage=잔여` 로 내보낸다
      // (opennextjs/aws routing/util.js setCacheControl). 그래서 응답의 s-maxage 는 이 값이되
      // 배포 뒤 시간이 지나면 줄어든다 — 클라이언트 캐시( max-age )는 0 그대로 둔다.
      "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
