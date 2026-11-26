import { Card } from "@astryxdesign/core/Card";
import { Badge } from "@astryxdesign/core/Badge";
import type { Metadata } from "next";
import Link from "next/link";
import { loadCompares } from "@/lib/compares";
import { SITE_NAME, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "제도 비교 — 버팀목 vs 신생아 특례, 실업급여 vs 국민취업지원제도",
  description:
    "버팀목 vs 신생아 특례대출, 실업급여 vs 국민취업지원제도, 육아휴직급여 vs 부모급여 — 헷갈리는 제도의 조건·금액·중복 수혜를 표로 비교했어요.",
  keywords: ["제도 비교", "버팀목 vs 신생아 특례", "실업급여 국민취업지원제도", "육아휴직급여 부모급여", "중복 수혜"],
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

// 목록도 DB 우선 — 새 비교가 curated_pages 에 들어오면 배포 없이 보인다 (없으면 정적)
export const revalidate = 300;

export default async function CompareHubPage() {
  const compares = await loadCompares();
  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="mx-auto max-w-5xl px-4 py-10">
        <nav aria-label="위치" className="mb-4 text-[13px] text-[var(--text-subtle)]">
          <Link href="/" className="hover:text-[var(--text)]">홈</Link>
          <span className="mx-1.5">/</span>
          <span className="text-[var(--text-muted)]">제도 비교</span>
        </nav>

        <div className="mb-8">
          <Badge variant="neutral" label="“둘 다 받을 수 있나?”" />
          <h1 className="text-[1.6rem] font-extrabold text-[var(--text)]">제도 비교</h1>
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
                  <h2 className="mb-1 text-[17px] font-bold leading-snug text-[var(--text)]">{c.title}</h2>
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

        <div className="mt-8 rounded-[var(--r-lg)] border border-[var(--border)] bg-white p-5">
          <h2 className="mb-2 text-base font-bold text-[var(--text)]">신청 순서가 궁금하다면</h2>
          <p className="mb-3 text-[15px] text-[var(--text-muted)]">상황별 가이드에서 준비서류와 신청 순서를 체크리스트로 볼 수 있어요.</p>
          <Link href="/guide" className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--border)] bg-[var(--bg)] px-3.5 text-[14px] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]">
            상황별 가이드 보기 →
          </Link>
        </div>
      </div>
    </div>
  );
}
