/**
 * 이번 주 새 지원·마감 임박 — 올 때마다 달라지는 페이지 (재방문 이유).
 * 최근 7일 새로 올라온 지원 + 7일 안에 마감하는 지원. 둘 다 적으면 광고·색인을 거둔다.
 */
import { Breadcrumbs, BreadcrumbItem } from "@astryxdesign/core/Breadcrumbs";
import type { Metadata } from "next";
import { Badge } from "@astryxdesign/core/Badge";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import Link from "next/link";
import ProgramCard from "@/components/ProgramCard";
import AdGate from "@/components/AdGate";
import NoAds from "@/components/NoAds";
import AlertCta from "@/components/AlertCta";
import { listLatestAndClosing } from "@/lib/db";
import { isThinListing } from "@/lib/ad-policy";
import { SITE_NAME, SITE_URL } from "@/lib/site";

// 2026-12-03: 시간 갱신(ISR)을 끄고 배포 때 만든 HTML 을 그대로 쓴다.
// 5분·30분 갱신이던 때 이 화면이 간헐 500 이었다 — 캐시가 지난 뒤의 재생성이 Workers 무료 CPU
// 10ms 를 넘겨 죽으면 Next 의 요청 간 중복제거 프로미스가 끝나지 않은 채 남고, 다음 요청이
// 그걸 기다리다 500("This promise was created by a request that has since ended")이 됐다.
// 내용 갱신은 매일 06:10 수집 뒤 재배포로 하고, 목록·후기는 화면이 /api 로 받아 덮는다.
// 경위·되돌리는 법: docs/isr-cache.md
export const revalidate = false;

const TITLE = "이번 주 새 정부지원사업·마감 임박 지원";
const DESCRIPTION =
  "최근 7일 동안 새로 올라온 정부·지자체 지원사업과 7일 안에 신청이 끝나는 지원을 한곳에 모았어요. 매일 새로 확인하니 놓치기 쉬운 마감을 먼저 챙겨 보세요.";

export async function generateMetadata(): Promise<Metadata> {
  const data = await listLatestAndClosing(7).catch(() => null);
  const thin = data !== null && isThinListing(data.fresh.length + data.closing.length);
  return {
    ...(thin ? { robots: { index: false, follow: true } } : {}),
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: `${SITE_URL}/latest` },
    openGraph: { images: [{ url: `${SITE_URL}/og-default.png`, width: 1200, height: 630 }], title: TITLE, description: DESCRIPTION, url: `${SITE_URL}/latest`, siteName: SITE_NAME },
  };
}

export default async function LatestPage() {
  const { fresh, closing, freshTotal, closingTotal } = await listLatestAndClosing(7).catch(() => ({ fresh: [], closing: [], freshTotal: 0, closingTotal: 0 }));
  // 배포 때 그리는 카드 수 — 2026-12-18 점검: 이 화면이 343KB 로 네 사이트 목록 중 가장 컸다(카드 30+30장).
  // 첫 화면은 "마감이 가깝다·새롭다"를 알리는 자리이므로 묶음마다 12장(모바일 4화면)만 그린다.
  // 나머지는 이미 아래 안내가 가리키는 전체 목록(/?sort=deadline·/?sort=latest)에서 이어진다.
  const FIRST = 12;
  const closingShown = closing.slice(0, FIRST);
  const freshShown = fresh.slice(0, FIRST);
  const total = freshShown.length + closingShown.length;
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      {isThinListing(total) && <NoAds />}
      <div className="mb-4">
        <Breadcrumbs label="경로" separator="›" variant="supporting">
        <BreadcrumbItem href="/">홈</BreadcrumbItem>
<BreadcrumbItem isCurrent>이번 주 새 소식</BreadcrumbItem>
      </Breadcrumbs>
      </div>

      <header className="mb-8">
        <Heading level={1}>{TITLE}</Heading>
        <Text as="p" display="block" color="secondary" className="mt-2 max-w-2xl text-[15px] leading-[1.75]">{DESCRIPTION}</Text>
        <Text as="p" display="block" color="secondary" className="mt-2">{today} 기준</Text>
      </header>

      <section className="mb-10" aria-labelledby="closing">
        <Heading level={2} id="closing" className="mb-1">
          마감 임박 <span className="text-[var(--danger)]">{closingTotal}</span>
          {closingTotal > closingShown.length && (
            <Text color="secondary" weight="normal" className="ml-2">
              7일 안에 마감하는 {closingTotal}건 중 마감이 가까운 {closingShown.length}건
            </Text>
          )}
        </Heading>
        {closingTotal > closingShown.length && (
          <Text as="p" display="block" color="secondary" className="mb-3 text-[13.5px]">
            나머지 {closingTotal - closingShown.length}건은{" "}
            <Link href="/?sort=deadline" className="underline underline-offset-2 text-[var(--accent-dark)]">마감임박순 전체 목록</Link>
            에서 볼 수 있어요.
          </Text>
        )}
        {closingShown.length ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {closingShown.map((p) => (
              <ProgramCard key={p.id} data={p} /> /* D-day 는 카드가 이미 보여 준다 */
            ))}
          </div>
        ) : (
          <Card elevation="low" padding={6}>
            <Text as="p" display="block" justify="center" color="secondary">7일 안에 마감하는 지원이 없어요.</Text>
          </Card>
        )}
      </section>

      {closingShown.length > 0 && freshShown.length > 0 && <AdGate surface="grid" slot="list-feed" className="ad-banner-wrap ad-infeed mb-10" />}

      <section className="mb-10" aria-labelledby="fresh">
        <Heading level={2} id="fresh" className="mb-1">
          {/* 이름과 숫자를 홈 타일·/open 과 같게 — "새 소식"·"새로 올라온" 이 섞이면서 숫자도 달라 보였다(2026-12-11) */}
          이번 주 새로 올라온 지원 <span className="text-[var(--accent)]">{freshTotal}</span>
          {freshTotal > freshShown.length && (
            <Text color="secondary" weight="normal" className="ml-2">
              최근 7일 {freshTotal}건 중 최신 {freshShown.length}건
            </Text>
          )}
        </Heading>
        {freshTotal > freshShown.length && (
          <Text as="p" display="block" color="secondary" className="mb-2 text-[13.5px]">
            나머지 {freshTotal - freshShown.length}건은{" "}
            <Link href="/?sort=latest" className="underline underline-offset-2 text-[var(--accent-dark)]">최신순 전체 목록</Link>
            에서 볼 수 있어요.
          </Text>
        )}
        <Text as="p" display="block" color="secondary" className="mb-3">
          <strong className="text-[var(--accent)]">새 공고</strong>는 최근 7일 안에 공고·접수가 시작된 지원,{" "}
          <strong>새로 정리</strong>는 공고는 전부터 있었지만 이번 주에 쉬운 말로 정리해 올린 지원이에요.
        </Text>
        {freshShown.length ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {freshShown.map((p) => (
              <div key={p.id} className="relative">
                <span className="absolute -top-2 right-3 z-10">
                  <Badge variant={p.kind === "new" ? "info" : "neutral"} label={p.kind === "new" ? "새 공고" : "새로 정리"} />
                </span>
                <ProgramCard data={p} />
              </div>
            ))}
          </div>
        ) : (
          <Card elevation="low" padding={6}>
            <Text as="p" display="block" justify="center" color="secondary">
              이번 주에 새로 올라온 지원이 아직 없어요. <Link href="/" className="underline">전체 지원 보기</Link>
            </Text>
          </Card>
        )}
      </section>

      <AlertCta topic="내 조건에 맞는" hideLatest />
    </div>
  );
}
