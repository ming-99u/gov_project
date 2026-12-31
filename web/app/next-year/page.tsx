/**
 * 내년 대비 허브 — `{다음 해}년 달라지는 정부지원금·기준` (2026-12-04).
 *
 * 연말마다 같은 질문이 온다: "내년엔 얼마로 바뀌나요?" 그 답은 제도마다 고시·법령 개정 시점이 달라
 * 한 화면에 모아 두면 유용하다. 연도는 lib/next-year.ts 가 계산하므로 코드에 연도를 박지 않는다.
 *
 * 원칙
 *  · 숫자를 지어내지 않는다. 아직 고시되지 않은 값은 '발표 예정'으로 두고, 무엇을 언제 확인하면 되는지 적는다.
 *  · 제도 일정(매년 1월 1일 적용, 7월 고시 …)처럼 이미 정해진 규칙은 '확정'으로 표시한다.
 *  · 계산기·비교표로 바로 이어 준다 — 값을 확인한 사람이 자기 숫자를 계산해 볼 수 있게.
 */
import { Breadcrumbs, BreadcrumbItem } from "@astryxdesign/core/Breadcrumbs";
import type { Metadata } from "next";
import { Badge } from "@astryxdesign/core/Badge";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import Link from "next/link";
import { nextYearInfo, nextYearLead } from "@/lib/next-year";
import { confirmedFigures } from "@/lib/next-year-figures";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { kstToday } from "@/lib/deadline";

// 배포 때 만든 HTML 그대로 (하루 한 번 재배포로 갱신, docs/isr-cache.md)
export const revalidate = false;

interface Row {
  /** 무엇이 달라지나 */
  item: string;
  /** 확정 = 이미 법령·규칙으로 정해진 것 / pending = 발표 전 */
  status: "confirmed" | "pending";
  /** 지금 알 수 있는 내용 */
  what: string;
  /** 언제 확인할 수 있나 */
  when: string;
  href?: string;
  linkLabel?: string;
}

/** 제도 일정은 해마다 같다 — 값이 아니라 '언제 정해지는지'라서 연도와 무관하게 확정으로 적는다 */
function rowsFor(year: number): Row[] {
  // 이미 고시된 숫자가 있으면 싣는다 — 없으면(전환 전) 예전처럼 일정만 적는다
  const figures = confirmedFigures(year);
  return [
    {
      item: "기준 중위소득",
      status: figures.medianIncome ? "confirmed" : "pending",
      what:
        figures.medianIncome ??
        `${year}년 기준 중위소득은 보건복지부 고시로 정해져요. 복지 자격(생계·의료·주거급여)의 기준선이 됩니다.`,
      when: figures.medianIncome
        ? "보건복지부 고시(매년 7월 말) — 가구원 수별 금액은 복지 자격 진단에서 볼 수 있어요."
        : "매년 7월 말 고시 — 이 페이지는 고시 뒤 다음 배포에 반영됩니다.",
      href: "/calculator/welfare",
      linkLabel: "내 소득이 몇 %인지 계산",
    },
    {
      item: "기초연금",
      status: "pending",
      what: `${year}년 선정기준액과 월 지급액은 매년 새로 정해져요. 물가상승률이 반영됩니다.`,
      when: "매년 1월 시행 — 전년도 12월에 발표.",
      href: "/calculator/basic-pension",
      linkLabel: "기초연금 계산기",
    },
    {
      item: "최저임금",
      status: "confirmed",
      what:
        figures.minWage ??
        `${year}년 최저임금은 매년 8월 5일까지 고시되고, 그해 1월 1일부터 적용돼요. 실업급여 하한액도 이 값에 연동됩니다.`,
      when: figures.minWage ? "고용노동부 고시(매년 8월 5일까지) — 실업급여 하한액도 이 값에 연동돼요." : "고시는 매년 8월 — 확정되는 대로 반영합니다.",
      href: "/calculator/unemployment",
      linkLabel: "실업급여 계산기",
    },
    {
      item: "실업급여(구직급여)",
      status: "pending",
      what: figures.unemploymentLower
        ? `${figures.unemploymentLower} 수급 기간(120~270일)은 제도가 바뀌지 않는 한 그대로예요.`
        : `${year}년 하루 상한액·하한액은 최저임금과 예산에 따라 정해져요. 수급 기간(120~270일)은 제도가 바뀌지 않는 한 그대로예요.`,
      when: "매년 1월 시행 — 최저임금 고시 뒤 확정.",
      href: "/calculator/unemployment",
      linkLabel: "실업급여 계산기",
    },
    {
      item: "근로장려금·자녀장려금",
      status: "pending",
      what: `${year}년 지급액·재산 기준은 국세청 고시로 정해져요. 신청은 5월과 9월에 나뉘어 열립니다.`,
      when: "매년 1~2월 국세청 안내 — 확정 뒤 반영.",
      href: "/calculator/earned-income",
      linkLabel: "근로장려금 계산기",
    },
    {
      item: "육아휴직 급여·부모급여",
      status: "pending",
      what: `${year}년 급여 상한과 부모급여 지급액은 정부 예산안·법령 개정에 따라 달라져요. 확대 여부가 매년 논의됩니다.`,
      when: "국회 예산 확정(12월) 뒤 시행령으로 확정.",
      href: "/calculator/parental-leave",
      linkLabel: "육아휴직 급여 계산기",
    },
    {
      item: "청년·주거 지원사업",
      status: "pending",
      what: `${year}년도 청년 월세·전세자금·도약계좌 같은 사업은 부처별 예산과 공고로 정해져요. 사업마다 접수 시기가 다릅니다.`,
      when: "연초부터 부처별 공고 — 새 공고는 목록에 자동으로 올라옵니다.",
      href: "/open",
      linkLabel: "지금 신청 가능한 지원 보기",
    },
  ];
}

function metadataFor(year: number): Metadata {
  const title = `${year}년 달라지는 정부지원금·기준`;
  const description = `${year}년 기준 중위소득·기초연금·최저임금·실업급여·근로장려금·육아휴직 급여가 어떻게 정해지는지, 확정된 일정과 아직 발표 전인 항목을 구분해 정리했어요.`;
  return {
    title,
    description,
    alternates: { canonical: `${SITE_URL}/next-year` },
    openGraph: { title, description, url: `${SITE_URL}/next-year`, siteName: SITE_NAME, images: [{ url: `${SITE_URL}/og-default.png`, width: 1200, height: 630 }] },
  };
}

export async function generateMetadata(): Promise<Metadata> {
  return metadataFor(nextYearInfo().year);
}

export default function NextYearPage() {
  const { year, phase } = nextYearInfo();
  const rows = rowsFor(year);
  const today = kstToday();

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-4">
        <Breadcrumbs label="경로" separator="›" variant="supporting">
          <BreadcrumbItem href="/">홈</BreadcrumbItem>
          <BreadcrumbItem isCurrent>{year}년 대비</BreadcrumbItem>
        </Breadcrumbs>
      </div>

      <header className="mb-8">
        <Heading level={1}>{year}년, 무엇이 달라지나요</Heading>
        <Text as="p" display="block" color="secondary" className="mt-2 max-w-2xl text-[15px] leading-[1.75]">{nextYearLead(phase, year)}</Text>
        <Text as="p" display="block" color="secondary" className="mt-2 text-[13.5px]">
          {today} 기준 · 이 페이지는 매년 11월에 다음 해 기준으로 자동으로 바뀝니다.
        </Text>
      </header>

      <div className="mb-6 flex flex-wrap items-center gap-2 text-[13.5px]">
        <Badge variant="info" label="확정" />
        <span className="text-[var(--text-muted)]">이미 법령·규칙으로 정해진 것</span>
        <Badge variant="neutral" label="발표 예정" />
        <span className="text-[var(--text-muted)]">고시·예산 확정 뒤 숫자가 정해지는 것</span>
      </div>

      <div className="space-y-3">
        {rows.map((r) => (
          <Card key={r.item} elevation="low" padding={5}>
            <div className="flex flex-wrap items-center gap-2">
              <Heading level={2} className="text-[17px]">{r.item}</Heading>
              <Badge variant={r.status === "confirmed" ? "info" : "neutral"} label={r.status === "confirmed" ? "확정" : "발표 예정"} />
            </div>
            <p className="mt-2 text-[14.5px] leading-relaxed text-[var(--text-muted)]">{r.what}</p>
            <p className="mt-1.5 text-[13px] text-[var(--text-subtle)]">확인 시점: {r.when}</p>
            {r.href && (
              <p className="mt-2 text-[13.5px]">
                <Link href={r.href} className="font-semibold text-[var(--accent-dark)] underline underline-offset-2">
                  {r.linkLabel ?? "관련 계산기"} →
                </Link>
              </p>
            )}
          </Card>
        ))}
      </div>

      <Card variant="muted" padding={5} className="mt-8">
        <p className="text-[13.5px] leading-relaxed text-[var(--text-muted)]">
          새 기준이 고시되면 계산기·목록에 먼저 반영하고 이 페이지를 갱신해요. 틀린 내용을 발견하면{" "}
          <Link href="/contact" className="font-semibold text-[var(--accent-dark)] underline underline-offset-2">오류 신고</Link>
          로 알려 주세요.
        </p>
      </Card>
    </div>
  );
}
