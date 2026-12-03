import { Breadcrumbs, BreadcrumbItem } from "@astryxdesign/core/Breadcrumbs";
import { Heading } from "@astryxdesign/core/Heading";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Badge } from "@astryxdesign/core/Badge";
import type { Metadata } from "next";
import Link from "next/link";
import { loadCompares } from "@/lib/compares";
import { HIGH_VALUE_GUIDES, REGIONAL_HUBS } from "@/lib/compare-hubs";
import { SITE_NAME, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "제도 비교 — 버팀목 vs 신생아 특례, 실업급여 vs 국민취업지원제도, 지역별 사망위로금",
  description:
    "버팀목 vs 신생아 특례대출, 실업급여 vs 국민취업지원제도, 육아휴직급여 vs 부모급여 — 헷갈리는 제도의 조건·금액·중복 수혜를 표로 비교했어요. 지역별 사망위로금·장학금·출산축하금도 모았습니다.",
  keywords: ["제도 비교", "버팀목 vs 신생아 특례", "실업급여 국민취업지원제도", "육아휴직급여 부모급여", "중복 수혜", "지역별 사망위로금", "지역별 장학금"],
  alternates: { canonical: `${SITE_URL}/compare` },
  openGraph: {
    title: "제도 비교",
    description: "헷갈리는 제도를 조건·금액·중복 수혜로 비교했어요.",
    url: `${SITE_URL}/compare`,
    siteName: SITE_NAME,
    locale: "ko_KR",
    type: "website",
  },
};

// 목록도 DB 우선 — 새 비교가 curated_pages 에 들어오면 **다음 배포부터** 보인다 (없으면 정적)
// 2026-12-03: 시간 갱신(ISR)을 끄고 배포 때 만든 HTML 을 그대로 쓴다.
// 5분·30분 갱신이던 때 이 화면이 간헐 500 이었다 — 캐시가 지난 뒤의 재생성이 Workers 무료 CPU
// 10ms 를 넘겨 죽으면 Next 의 요청 간 중복제거 프로미스가 끝나지 않은 채 남고, 다음 요청이
// 그걸 기다리다 500("This promise was created by a request that has since ended")이 됐다.
// 내용 갱신은 매일 06:10 수집 뒤 재배포로 하고, 목록·후기는 화면이 /api 로 받아 덮는다.
// 경위·되돌리는 법: docs/isr-cache.md
export const revalidate = false;

export default async function CompareHubPage() {
  const compares = await loadCompares();
  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="mx-auto max-w-5xl px-4 py-10">
        <div className="mb-4">
          <Breadcrumbs label="위치" separator="›" variant="supporting">
          <BreadcrumbItem href="/">홈</BreadcrumbItem>
<BreadcrumbItem isCurrent>제도 비교</BreadcrumbItem>
        </Breadcrumbs>
        </div>

        <div className="mb-8">
          <Badge variant="neutral" label="“둘 다 받을 수 있나?”" />
          <Heading level={1}>제도 비교</Heading>
          <p className="mt-2 text-[15px] leading-relaxed text-[var(--text-muted)]">
            이름은 비슷한데 조건과 금액이 다른 제도를 나란히 놓았습니다. 중복으로 받을 수 있는지, 한쪽을 고르면
            얼마나 차이가 나는지 표로 확인하세요.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {compares.map((c) => (
            <Link key={c.slug} href={`/compare/${c.slug}`} className="block rounded-[var(--r-lg)]" aria-label={`${c.title} 비교 보기`}>
              <Card elevation="low" className="card-hover group flex h-full flex-col overflow-hidden">
                <div className="h-[3px] w-full shrink-0" style={{ background: c.color }} />
                <div className="flex flex-1 flex-col p-4">
                  <span className="mb-2 text-[13px] font-bold" style={{ color: c.color }}>{c.short}</span>
                  <Heading level={2} className="mb-1">{c.title}</Heading>
                  <p className="flex-1 text-[15px] leading-relaxed text-[var(--text-muted)]">{c.description}</p>
                  <span className="mt-3 flex items-center gap-0.5 text-[14px] font-semibold text-[var(--text-subtle)] transition-colors group-hover:text-[var(--accent-dark)]">
                    비교표 보기
                    <svg className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </span>
                </div>
              </Card>
            </Link>
          ))}
        </div>

        <Card elevation="low" padding={5} className="mt-8">
          <Heading level={2} className="mb-2">지역별로 같은 제도 — 우리 지역은 얼마인가</Heading>
          <p className="mb-3 text-[15px] text-[var(--text-muted)]">
            같은 이름의 제도라도 지자체 조례에 따라 금액과 대상이 달라요. 지역을 한 표에 모아 비교합니다.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {REGIONAL_HUBS.map((h) => (
              <Link key={h.slug} href={`/compare/regional/${h.slug}`} className="block rounded-[var(--r-lg)]" aria-label={`${h.title} 지역별 비교`}>
                <Card elevation="low" className="card-hover group flex h-full flex-col overflow-hidden">
                  <div className="h-[3px] w-full shrink-0" style={{ background: h.color }} />
                  <div className="flex flex-1 flex-col p-4">
                    <span className="mb-1 text-[13px] font-bold" style={{ color: h.color }}>지역별 비교</span>
                    <Heading level={3} className="mb-1">{h.title}</Heading>
                    <p className="flex-1 text-[14px] leading-relaxed text-[var(--text-muted)]">{h.short}</p>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        </Card>

        <Card elevation="low" padding={5} className="mt-4">
          <Heading level={2} className="mb-2">금액이 큰 비교 — 대출·장려금·보험료</Heading>
          <p className="mb-3 text-[15px] text-[var(--text-muted)]">
            비교표로 끝내지 않고 내 숫자로 계산까지 이어서 볼 수 있어요.
          </p>
          <ul className="divide-y divide-[var(--border)]">
            {HIGH_VALUE_GUIDES.map((g) => (
              <li key={g.href}>
                <Link href={g.href} className="group flex items-start justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block text-[14.5px] font-semibold text-[var(--text)] group-hover:text-[var(--accent-dark)]">{g.label}</span>
                    <span className="mt-0.5 block text-[13px] leading-relaxed text-[var(--text-subtle)]">{g.note}</span>
                  </span>
                  <span aria-hidden="true" className="shrink-0 text-[var(--text-subtle)] transition-transform group-hover:translate-x-0.5">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card elevation="low" padding={5} className="mt-8">
          <Heading level={2} className="mb-2">신청 순서가 궁금하다면</Heading>
          <p className="mb-3 text-[15px] text-[var(--text-muted)]">상황별 가이드에서 준비서류와 신청 순서를 체크리스트로 볼 수 있어요.</p>
          <Button href="/guide" label="상황별 가이드 보기 →" />
        </Card>
      </div>
    </div>
  );
}
