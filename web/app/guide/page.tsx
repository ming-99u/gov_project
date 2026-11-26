import { Card } from "@astryxdesign/core/Card";
import { Badge } from "@astryxdesign/core/Badge";
import type { Metadata } from "next";
import Link from "next/link";
import { loadGuides } from "@/lib/guides";
import { SITE_NAME, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "상황별 지원 가이드 — 신혼·퇴사·전세·청년·육아",
  description:
    "신혼·임신, 퇴사·구직, 전세·내집마련, 1인가구·청년, 육아·돌봄 — 상황마다 준비서류와 신청 순서를 체크리스트로 정리했어요. 관련 계산기와 제도 비교로 바로 이어져요.",
  keywords: ["상황별 지원금", "정부지원 신청 순서", "준비서류 체크리스트", "신혼 지원", "퇴사 지원", "전세 준비", "청년 지원", "육아 지원"],
  alternates: { canonical: `${SITE_URL}/guide` },
  openGraph: {
    title: "상황별 지원 가이드",
    description: "상황마다 준비서류와 신청 순서를 한 번에 확인하세요.",
    url: `${SITE_URL}/guide`,
    siteName: SITE_NAME,
    locale: "ko_KR",
    type: "website",
  },
};

// 목록도 DB 우선 — 새 가이드가 curated_pages 에 들어오면 배포 없이 보인다 (없으면 정적)
export const revalidate = 300;

export default async function GuideHubPage() {
  const guides = await loadGuides();
  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="mx-auto max-w-5xl px-4 py-10">
        <nav aria-label="위치" className="mb-4 text-[13px] text-[var(--text-subtle)]">
          <Link href="/" className="hover:text-[var(--text)]">홈</Link>
          <span className="mx-1.5">/</span>
          <span className="text-[var(--text-muted)]">상황별 가이드</span>
        </nav>

        <div className="mb-8">
          <Badge variant="neutral" label="신청 순서가 헷갈릴 때" />
          <h1 className="text-[1.6rem] font-extrabold text-[var(--text)]">상황별 지원 가이드</h1>
          <p className="mt-2 text-[15px] leading-relaxed text-[var(--text-muted)]">
            지원금은 많은데 &ldquo;그래서 뭘 먼저 하지?&rdquo;에서 막히기 쉬워요. 상황마다 준비서류와 신청 순서를
            체크리스트로 묶었습니다. 각 단계에서 바로 계산기와 제도 비교로 넘어갈 수 있어요.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {guides.map((g) => (
            <Link key={g.slug} href={`/guide/${g.slug}`} className="block rounded-[var(--r-lg)]" aria-label={`${g.title} 열기`}>
              <Card elevation="low" className="card-hover group flex h-full flex-col overflow-hidden">
                <div className="h-[3px] w-full shrink-0" style={{ background: g.color }} />
                <div className="flex flex-1 flex-col p-4">
                  <span className="mb-2 text-[13px] font-bold" style={{ color: g.color }}>
                    {g.steps.length}단계 체크리스트
                  </span>
                  <h2 className="mb-1 text-[17px] font-bold text-[var(--text)]">{g.title}</h2>
                  <p className="flex-1 text-[15px] leading-relaxed text-[var(--text-muted)]">{g.short}</p>
                  <span className="mt-3 flex items-center gap-0.5 text-[14px] font-semibold text-[var(--text-subtle)] transition-colors group-hover:text-[var(--accent-dark)]">
                    순서 보기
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
          <h2 className="mb-2 text-base font-bold text-[var(--text)]">제도끼리 헷갈릴 때는</h2>
          <p className="mb-3 text-[15px] text-[var(--text-muted)]">겹치는 제도는 조건과 중복 수혜 여부를 표로 비교해 두었어요.</p>
          <Link href="/compare" className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--border)] bg-[var(--bg)] px-3.5 text-[14px] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]">
            제도 비교 전체 보기 →
          </Link>
        </div>
      </div>
    </div>
  );
}
