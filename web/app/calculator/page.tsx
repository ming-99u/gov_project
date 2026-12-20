import { Heading } from "@astryxdesign/core/Heading";
import { Card } from "@astryxdesign/core/Card";
import { Badge } from "@astryxdesign/core/Badge";
import Link from "next/link";
import { Metadata } from "next";
import CalcIcon from "@/components/CalcIcon";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { RULES_YEAR } from "@/lib/calc-rules";

export const metadata: Metadata = {
  title: `${RULES_YEAR} 생활 계산기 모음`,
  description:
    "퇴직금, 실업급여, 근로장려금, 기초연금, 전세대출 이자, 청약 가점, 건강보험료, 육아휴직 급여, 복지 자격 진단까지 — 생활에 필요한 계산기를 한곳에서 이용하세요.",  // 자기 canonical — 없으면 레이아웃 값(홈)을 물려받아 서치콘솔에서 "대체 페이지"로 빠졌다(2026-12-12).
  // 레이아웃(calculator/layout.tsx)에 두지 않는 까닭: 하위 계산기로 내려가면 그 페이지들이 허브를 가리키게 된다.
  alternates: { canonical: `${SITE_URL}/calculator` },
};

/** 색은 카드 상단 얇은 선과 아이콘에만 쓴다 — 본문은 중립을 유지. */
const CALCULATORS = [
  {
    slug: "salary",
    href: "/calculator/salary",
    title: "연봉 실수령액 계산기",
    desc: "연봉에서 4대 보험·소득세를 빼고 매달 받는 월급을 계산합니다",
    color: "#2F6F8F",
    tag: "신규",
  },
  {
    slug: "year-end-tax",
    href: "/calculator/year-end-tax",
    title: "연말정산 환급 예상 계산기",
    desc: "카드·연금저축·월세로 2027년 연말정산 환급액을 어림합니다",
    color: "#7A5A2F",
    tag: "신규",
  },
  {
    slug: "weekly-holiday-pay",
    href: "/calculator/weekly-holiday-pay",
    title: "주휴수당·알바 월급 계산기",
    desc: "시급·근무시간으로 주휴수당과 한 달 월급을 계산합니다",
    color: "#3F7F5F",
    tag: "신규",
  },
  {
    slug: "severance",
    href: "/calculator/severance",
    title: "퇴직금 계산기",
    desc: "입사일·퇴사일·월급으로 퇴직금을 계산합니다",
    color: "#75478C",
    tag: "인기",
  },
  {
    slug: "unemployment",
    href: "/calculator/unemployment",
    title: "실업급여 계산기",
    desc: "고용 기간·급여로 구직급여 일액과 총 수령액을 계산합니다",
    color: "#3B7392",
    tag: "인기",
  },
  {
    slug: "apartment",
    href: "/calculator/apartment",
    title: "청약 가점 계산기",
    desc: "무주택 기간·부양가족·청약통장으로 청약 가점을 계산합니다",
    color: "#4A8757",
    tag: null,
  },
  {
    slug: "health-insurance",
    href: "/calculator/health-insurance",
    title: "건강보험료 계산기",
    desc: "월 보수로 건강보험료·장기요양·고용보험료를 계산합니다",
    color: "#B84A63",
    tag: null,
  },
  {
    slug: "parental-leave",
    href: "/calculator/parental-leave",
    title: "육아휴직 급여 계산기",
    desc: "통상임금으로 월별 육아휴직 급여 상·하한을 계산합니다",
    color: "#B07B1E",
    tag: null,
  },
  {
    slug: "welfare",
    href: "/calculator/welfare",
    title: "복지 자격 진단",
    desc: "소득·가구원 수로 받을 수 있는 정부 지원사업을 찾아드립니다",
    color: "#7A6656",
    tag: null,
  },
  {
    slug: "earned-income",
    href: "/calculator/earned-income",
    title: "근로장려금 계산기",
    desc: "가구유형·총급여액·재산으로 예상 근로장려금을 계산합니다",
    color: "#2F7A63",
    tag: "신규",
  },
  {
    slug: "basic-pension",
    href: "/calculator/basic-pension",
    title: "기초연금 모의계산기",
    desc: "소득·재산으로 예상 월 기초연금을 계산합니다",
    color: "#94572F",
    tag: "신규",
  },
  {
    slug: "jeonse-loan",
    href: "/calculator/jeonse-loan",
    title: "전세대출 한도·이자 비교",
    desc: "보증금·소득으로 버팀목·신생아 특례 한도와 월 이자를 비교합니다",
    color: "#45608F",
    tag: "신규",
  },
] as const;

export default function CalculatorHubPage() {
  // 모음 페이지 구조화 데이터 — 검색엔진에 계산기 목록을 ItemList 로 알린다 (각 계산기 페이지는 CalcGuide 가 WebApplication+FAQPage 를 낸다)
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${SITE_URL}/calculator#page`,
        name: "생활 계산기 모음",
        url: `${SITE_URL}/calculator`,
        inLanguage: "ko-KR",
        isPartOf: { "@type": "WebSite", name: SITE_NAME, url: SITE_URL },
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: CALCULATORS.length,
          itemListElement: CALCULATORS.map((c, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: c.title,
            description: c.desc,
            url: `${SITE_URL}${c.href}`,
          })),
        },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "홈", item: SITE_URL },
          { "@type": "ListItem", position: 2, name: "생활 계산기", item: `${SITE_URL}/calculator` },
        ],
      },
    ],
  };
  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="mx-auto max-w-5xl px-4 py-10">

        <div className="mb-8">
          <Badge variant="neutral" label="신청 전, 간편하게 확인" />
          <Heading level={1}>{RULES_YEAR} 생활 계산기</Heading>
          <p className="mt-2 text-[15px] leading-relaxed text-[var(--text-muted)]">
            퇴직금부터 복지 자격까지, 자주 찾는 계산을 한곳에 모았습니다.
            입력한 값은 브라우저를 벗어나지 않습니다.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {CALCULATORS.map((c) => (
            <Link
              key={c.href}
              href={c.href}
              className="block rounded-[var(--r-lg)]"
              aria-label={`${c.title} 열기`}
            >
              <Card elevation="low" className="card-hover calculator-hub-card group flex h-full flex-col overflow-hidden">
                <div className="h-[3px] w-full shrink-0" style={{ background: c.color }} />
                <div className="flex flex-1 flex-col p-4">
                  <div className="mb-2.5 flex items-start justify-between gap-2">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--r-md)]"
                      style={{ background: `${c.color}14`, color: c.color }}
                    >
                      <CalcIcon name={c.slug} className="h-[18px] w-[18px]" />
                    </span>
                    {c.tag && <Badge variant="info" label={c.tag} />}
                  </div>

                  <Heading level={2} className="mb-1">{c.title}</Heading>
                  <p className="flex-1 text-[15px] leading-relaxed text-[var(--text-muted)]">
                    {c.desc}
                  </p>

                  <span className="mt-3 flex items-center gap-0.5 text-[14px] font-semibold text-[var(--text-subtle)] transition-colors group-hover:text-[var(--accent-dark)]">
                    계산하기
                    <svg className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </span>
                </div>
              </Card>
            </Link>
          ))}
        </div>

        <p className="mt-8 text-center text-[14px] leading-relaxed text-[var(--text-subtle)]">
          계산 결과는 참고용 추정치입니다. 실제 지급액은 개인 상황과 기관 심사에 따라 달라질 수 있습니다.
        </p>
      </div>
    </div>
  );
}
