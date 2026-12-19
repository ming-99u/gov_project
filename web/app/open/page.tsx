/**
 * 지금 신청 가능한 지원 모음 — `/open`
 *
 * 검색으로 들어온 사람이 "지금 뭘 신청할 수 있지"를 한 화면에서 훑고 여러 글을 눌러 나가게 하는 허브다.
 * 홈은 검색·지역·분야로 흩어져 있고 `/latest` 는 이번 주 새 소식만 보여 준다 — 이 화면은 **현재 신청 가능한 전체**를
 * 마감임박·지역·분야·대상으로 나눠 보여 준다.
 *
 * 정적 캐시(Workers 무료 10ms): 목록은 배포 때 한 번만 읽어 HTML 로 만든다(revalidate=false).
 * 검색어·지역 같은 주소 조건은 읽지 않는다 — 조건이 필요한 사람은 홈으로 보낸다(?q=·?sort= 는 브라우저가 처리).
 */
import { Breadcrumbs, BreadcrumbItem } from "@astryxdesign/core/Breadcrumbs";
import { Badge } from "@astryxdesign/core/Badge";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import Link from "next/link";
import type { Metadata } from "next";
import AdGate from "@/components/AdGate";
import NoAds from "@/components/NoAds";
import OpenSearch from "@/components/OpenSearch";
import { isThinListing } from "@/lib/ad-policy";
import { listOpenHubPrograms } from "@/lib/db";
import { buildOpenHub, OPEN_HUB_LIMIT, type OpenHubItem } from "@/lib/open-hub";
import { CATEGORY_PAGES, SITE_NAME, SITE_URL, dotJoin } from "@/lib/site";
import { categoryLabel } from "@/lib/constants";
import { kstToday } from "@/lib/deadline";

// 배포 때 만든 HTML 그대로 — 시간 갱신 없음(docs/isr-cache.md)
export const revalidate = false;

/**
 * 마감일이 있는 공고를 배포 때 그리는 건수 — 나머지는 "전체 목록"으로 넘긴다.
 * 2026-12-18 점검: 이 화면이 252KB(고유 /post/ 링크 56개)이고, Workers 무료 CPU 10ms 안에서 이 렌더가
 * 503 으로 죽는 요청의 한 축이었다. 목록 화면의 첫 화면은 고르는 자리이지 전부 읽는 자리가 아니므로
 * 24건(카드 4줄)으로 줄이고 나머지는 마감임박순 전체 목록(/sort=deadline)에서 보게 한다.
 */
const PERIOD_FIRST = 24;

const TITLE = "지금 신청 가능한 정부지원사업 총정리";
const DESCRIPTION =
  "마감이 지나지 않아 지금 바로 신청할 수 있는 정부·지자체 지원사업을 한곳에 모았어요. 마감임박·지역별·분야별·대상별로 나눠 보여 주니 조건에 맞는 지원을 빠르게 찾아보세요.";

export async function generateMetadata(): Promise<Metadata> {
  const rows = await listOpenHubPrograms(OPEN_HUB_LIMIT).catch(() => []);
  const hub = buildOpenHub(rows);
  const thin = isThinListing(hub.total);
  return {
    ...(thin ? { robots: { index: false, follow: true } } : {}),
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: `${SITE_URL}/open` },
    openGraph: { images: [{ url: `${SITE_URL}/og-default.png`, width: 1200, height: 630 }], title: TITLE, description: DESCRIPTION, url: `${SITE_URL}/open`, siteName: SITE_NAME },
  };
}

const CATEGORY_SLUG: Record<string, string> = Object.fromEntries(
  CATEGORY_PAGES.map((page) => [page.category, page.slug])
);

function ItemList({ items, empty, leadBadge }: { items: OpenHubItem[]; empty: string; leadBadge?: boolean }) {
  if (!items.length) return <Text as="p" color="secondary" className="mt-2">{empty}</Text>;
  return (
    <ul className="mt-3 divide-y divide-[var(--border)]">
      {items.map((item) => (
        <li key={item.slug} className="py-3">
          <div className="flex items-start justify-between gap-3">
            <Link
              href={`/post/${encodeURIComponent(item.slug)}`}
              className="min-w-0 text-[15px] font-semibold leading-snug text-[var(--text)] underline-offset-2 hover:underline"
            >
              {item.name}
            </Link>
            {/* 배지는 줄어들면 안 된다 — flex 가 같이 줄여 "새 공…"·"D…" 로 잘렸다(2026-12-10 점검).
                제목만 줄고 배지는 한 줄로 온전히 보여야 마감을 읽을 수 있다. */}
            <span className="shrink-0">
              {leadBadge ? (
                <Badge variant="info" label="새 공고" />
              ) : item.kind === "annual" && item.days === null ? (
                // 매년·정기 접수 — '상시'로 보이면 마감이 없는 것으로 오해한다 (2026-12-09)
                <Badge variant="neutral" label="정기 접수" />
              ) : item.kind === "unknown" && item.days === null ? (
                <Badge variant="neutral" label="기간 확인" />
              ) : (
                <Badge
                  variant={item.days !== null && item.days <= 7 ? "error" : "neutral"}
                  label={item.dday}
                />
              )}
            </span>
          </div>
          <p className="mt-1 text-[12.5px] text-[var(--text-subtle)]">
            {dotJoin([item.region, item.district, item.category ? categoryLabel(item.category) : null])}
            {leadBadge && item.dday !== "상시" && <>{"\u00a0· "}{item.dday}</>}
          </p>
        </li>
      ))}
    </ul>
  );
}

export default async function OpenPage() {
  const rows = await listOpenHubPrograms(OPEN_HUB_LIMIT).catch(() => []);
  const hub = buildOpenHub(rows);
  const thin = isThinListing(hub.total);
  const month = Number(kstToday().slice(5, 7));

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      {thin && <NoAds />}
      <Breadcrumbs label="경로" separator="›" variant="supporting">
        <BreadcrumbItem href="/">홈</BreadcrumbItem>
        <BreadcrumbItem isCurrent>지금 신청 가능한 지원</BreadcrumbItem>
      </Breadcrumbs>

      <header className="mt-4 mb-8">
        <Heading level={1}>{month}월, 지금 신청할 수 있는 지원 {hub.total}건</Heading>
        {/* 2026-12-09: "상시 491건" 하나로 묶어 세던 것을 기간·상시·연례·확인 필요로 나뉜다.
            매년 3~4월에 접수하는 사업까지 상시로 세면 사용자가 신청 시기를 놓친다. */}
        <Text as="p" display="block" color="secondary" className="mt-2">
          마감일이 있는 공고 {hub.period.length}건(오늘 마감 {hub.todayCount}건 · 7일 안 마감 {hub.closingSoon.length}건) ·
          상시 {hub.always}건 · 매년·정기 접수 {hub.annual}건 · 기간 확인 필요 {hub.unknown}건. 매일 새로 수집해 반영합니다.
        </Text>
        {/* 목록 화면에서도 검색 — 2026-12-19 점검: 홈에만 검색창이 있어 찾는 말이 있으면 홈으로 돌아가야 했다.
            결과는 홈이 그리므로 이 상자는 주소(`/?q=`)만 넘긴다. */}
        <div className="mt-5 max-w-xl">
          <OpenSearch />
        </div>
        {/* 링크 사이의 구분점은 앞 링크 쪽에 붙인다(줄바꿈 없는 공백 + '· ') — flex 항목으로 따로 두면 좁은 화면에서
            다음 줄이 '·'로 시작했다(2026-12-13, 390px). 링크 안의 '·'(이번 주 새 지원·마감 임박)도 줄 중간에서 끊기지 않게 nowrap. */}
        <p className="mt-3 text-sm leading-relaxed">
          <Link href="/?sort=deadline" className="whitespace-nowrap font-semibold text-[var(--accent-dark)] underline underline-offset-2">
            전체 목록에서 조건으로 찾기 →
          </Link>
          <span aria-hidden="true" className="text-[var(--text-subtle)]">{"\u00a0· "}</span>
          <Link href="/latest" className="whitespace-nowrap text-[var(--text-subtle)] underline underline-offset-2">
            이번 주 새 지원·마감 임박
          </Link>
          <span aria-hidden="true" className="text-[var(--text-subtle)]">{"\u00a0· "}</span>
          <Link href="/me" className="whitespace-nowrap text-[var(--text-subtle)] underline underline-offset-2">
            내 조건에 맞는 것만
          </Link>
        </p>
      </header>

      {/* 이번 주 새로 올라온 지원 — 마감임박순 목록만 보여 주면 마감이 먼 새 공고가 첫 화면에 안 보였다(2026-12-07). */}
      {hub.freshTotal > 0 && (
        <section className="mb-10" aria-labelledby="open-fresh">
          <div className="flex items-end justify-between gap-3">
            <Heading level={2} id="open-fresh">이번 주 새로 올라온 지원</Heading>
            <Text as="span" size="sm" color="secondary">
              {hub.freshToday > 0 ? `오늘 ${hub.freshToday}건 · ` : ""}최근 7일 {hub.freshTotal}건
            </Text>
          </div>
          <Card elevation="low" padding={5} className="mt-3">
            <ItemList items={hub.fresh.slice(0, 12)} empty="이번 주에 새로 올라온 지원이 아직 없어요." leadBadge />
            {hub.freshTotal > 12 && (
              <p className="mt-3 text-sm">
                <Link href="/latest" className="text-[var(--accent-dark)] underline underline-offset-2">
                  이번 주 새로 올라온 지원 모두 보기 →
                </Link>
              </p>
            )}
          </Card>
        </section>
      )}

      <section className="mb-10" aria-labelledby="open-closing">
        <div className="flex items-end justify-between gap-3">
          <Heading level={2} id="open-closing">7일 안에 마감하는 지원</Heading>
          <Text as="span" size="sm" color="secondary">{hub.closingSoon.length}건</Text>
        </div>
        <Card elevation="low" padding={5} className="mt-3">
          <ItemList items={hub.closingSoon.slice(0, 12)} empty="7일 안에 마감하는 지원이 아직 없어요." />
          {hub.closingSoon.length > 12 && (
            <p className="mt-3 text-sm">
              <Link href="/?sort=deadline" className="text-[var(--accent-dark)] underline underline-offset-2">
                마감임박순 전체 목록 보기 →
              </Link>
            </p>
          )}
        </Card>
      </section>

      {/* 목록 인피드 — 7일 안에 마감 목록과 마감일 있는 공고 뒤 두 자리(2026-12-17).
          이 화면의 목록은 카드가 아니라 줄 목록이라 줄 사이에 끼우지 않고, 목록이 끝나는 자리에 둔다.
          얇은 화면(thin)에는 둘 다 그리지 않는다 — /open 은 그때 noindex 이기도 하다. */}
      {!thin && (
        <div className="mb-10">
          <AdGate surface="grid" slot="list-feed" className="ad-banner-wrap ad-infeed" />
        </div>
      )}

      <section className="mb-10" aria-labelledby="open-region">
        <Heading level={2} id="open-region">지역으로 보기</Heading>
        <p className="mt-1 text-[13.5px] text-[var(--text-subtle)]">지역별 허브에서 그 지역 전용 지원과 전국 공통 지원을 함께 볼 수 있어요.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {hub.regions.map((region) =>
            region.name === "전국" ? (
              <Link key={region.name} href="/?sort=deadline" className="rounded-full border border-[var(--border)] px-3 py-1.5 text-[13px]">
                전국 공통 <strong>{region.count}</strong>
              </Link>
            ) : (
              <Link
                key={region.name}
                href={`/region/${encodeURIComponent(region.name)}`}
                className="rounded-full border border-[var(--border)] px-3 py-1.5 text-[13px] hover:border-[var(--accent)]"
              >
                {region.name} <strong>{region.count}</strong>
              </Link>
            )
          )}
        </div>
      </section>

      <section className="mb-10" aria-labelledby="open-category">
        <Heading level={2} id="open-category">분야로 보기</Heading>
        <div className="mt-3 flex flex-wrap gap-2">
          {hub.categories.map((category) => {
            const slug = CATEGORY_SLUG[category.name];
            const href = slug ? `/category/${slug}` : `/?cat=${encodeURIComponent(category.name)}&all=1`;
            return (
              <Link key={category.name} href={href} className="rounded-full border border-[var(--border)] px-3 py-1.5 text-[13px] hover:border-[var(--accent)]">
                {categoryLabel(category.name)} <strong>{category.count}</strong>
              </Link>
            );
          })}
        </div>
      </section>

      {hub.targets.length > 0 && (
        <section className="mb-10" aria-labelledby="open-target">
          <Heading level={2} id="open-target">대상으로 보기</Heading>
          <div className="mt-3 flex flex-wrap gap-2">
            {hub.targets.map((target) => (
              <Link
                key={target.name}
                href={`/?q=${encodeURIComponent(target.name)}&sort=deadline`}
                className="rounded-full border border-[var(--border)] px-3 py-1.5 text-[13px] hover:border-[var(--accent)]"
              >
                {target.name} <strong>{target.count}</strong>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="open-period">
        <div className="flex items-end justify-between gap-3">
          <Heading level={2} id="open-period">
            마감일이 있는 공고
          </Heading>
          <Text as="span" size="sm" color="secondary">{hub.period.length}건 · 마감임박순</Text>
        </div>
        {/* 상시 제도 491건에 묻혀 기간제 공고가 안 보이던 자리 — 기간 있는 것만 따로 먼저 보여 준다(2026-12-09) */}
        <Card elevation="low" padding={5} className="mt-3">
          <ItemList items={hub.period.slice(0, PERIOD_FIRST)} empty="지금은 마감일이 정해진 공고가 없어요." />
          {hub.period.length > PERIOD_FIRST && (
            <p className="mt-3 text-sm">
              <Link href="/?sort=deadline" className="text-[var(--accent-dark)] underline underline-offset-2">
                나머지 {hub.period.length - PERIOD_FIRST}건은 전체 목록에서 보기 →
              </Link>
            </p>
          )}
        </Card>
      </section>

      {!thin && (
        <div className="mb-10">
          <AdGate surface="grid" slot="list-feed" className="ad-banner-wrap ad-infeed" />
        </div>
      )}

      {hub.annual > 0 && (
        <section className="mb-10" aria-labelledby="open-annual">
          <div className="flex items-end justify-between gap-3">
            <Heading level={2} id="open-annual">
              매년 정해진 시기에 접수
            </Heading>
            <Text as="span" size="sm" color="secondary">{hub.annual}건</Text>
          </div>
          <p className="mt-1 text-[13.5px] text-[var(--text-subtle)]">
            공고·접수 시기가 따로 나오는 사업이에요. 지금은 열려 있지 않을 수 있으니 원문에서 기간을 확인하세요.
          </p>
          <Card elevation="low" padding={5} className="mt-3">
            <ItemList items={hub.annualItems.slice(0, 12)} empty="매년 정기 접수하는 사업이 아직 없어요." />
          </Card>
        </section>
      )}

      {hub.always > 0 && (
        <section className="mb-10" aria-labelledby="open-always">
          <div className="flex items-end justify-between gap-3">
            <Heading level={2} id="open-always">
              상시로 언제든 신청
            </Heading>
            <Text as="span" size="sm" color="secondary">{hub.always}건</Text>
          </div>
          <p className="mt-1 text-[13.5px] text-[var(--text-subtle)]">
            마감일 없이 계속 접수하는 제도예요. 조건만 맞으면 지금 바로 신청할 수 있어요.
          </p>
          <Card elevation="low" padding={5} className="mt-3">
            <ItemList items={hub.alwaysItems.slice(0, 12)} empty="상시로 접수하는 사업이 아직 없어요." />
            {hub.always > 12 && (
              <p className="mt-3 text-sm">
                <Link href="/?sort=deadline" className="text-[var(--accent-dark)] underline underline-offset-2">
                  상시 제도 전체 보기 →
                </Link>
              </p>
            )}
          </Card>
        </section>
      )}

      {hub.unknown > 0 && (
        <section className="mb-10" aria-labelledby="open-unknown">
          <div className="flex items-end justify-between gap-3">
            <Heading level={2} id="open-unknown">
              기간 확인이 필요한 공고
            </Heading>
            <Text as="span" size="sm" color="secondary">{hub.unknown}건</Text>
          </div>
          <p className="mt-1 text-[13.5px] text-[var(--text-subtle)]">
            공고마다 접수 기간이 달라 원문에서 확인해야 하는 사업이에요. 신청 전에 기간을 꼭 확인하세요.
          </p>
          <Card elevation="low" padding={5} className="mt-3">
            <ItemList items={hub.unknownItems.slice(0, 12)} empty="기간 확인이 필요한 공고가 없어요." />
          </Card>
        </section>
      )}

      <section aria-labelledby="open-all">
        <p className="mt-4 text-[13px] text-[var(--text-subtle)]">
          목록에 없는 지원도 있어요. <Link href="/calculator" className="underline underline-offset-2">계산기</Link>로 예상 금액을 확인하거나{" "}
          <Link href="/community" className="underline underline-offset-2">회원 후기</Link>에서 실제 신청 경험을 볼 수 있어요.
        </p>
      </section>
    </div>
  );
}
