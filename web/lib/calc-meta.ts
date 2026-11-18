/**
 * 계산기 페이지 metadata — 제목의 연도는 CALC_BASE_YEAR 하나로, 설명은 해설(lib/calc-guides.ts)과 같은 문장.
 */
import type { Metadata } from "next";
import { calcGuide } from "./calc-guides";
import { CALC_BASE_YEAR } from "./seo";
import { SITE_NAME, SITE_URL } from "./site";

/** 검색 결과 제목 — 레이아웃 template 이 " | 복지알리미" 를 붙인다 */
const TITLES: Record<string, string> = {
  unemployment: `실업급여 계산기 ${CALC_BASE_YEAR} — 하루 금액·수급 기간·총액`,
  "parental-leave": `육아휴직 급여 계산기 ${CALC_BASE_YEAR} — 월별 금액·6+6 제도`,
  "health-insurance": `건강보험료 계산기 ${CALC_BASE_YEAR} — 4대 보험 본인 부담`,
  severance: `퇴직금 계산기 ${CALC_BASE_YEAR} — 퇴직소득세·실수령액`,
  apartment: `청약 가점 계산기 ${CALC_BASE_YEAR} — 84점 만점 항목별 점수`,
  welfare: `${CALC_BASE_YEAR} 기준 중위소득 계산기 — 복지 자격 진단`,
  "earned-income": `근로장려금 계산기 ${CALC_BASE_YEAR} — 가구유형별 지급액·재산 감액`,
  "basic-pension": `기초연금 모의계산기 ${CALC_BASE_YEAR} — 단독 349,700원·부부 559,520원`,
  "jeonse-loan": `전세대출 한도·이자 비교 계산기 ${CALC_BASE_YEAR} — 버팀목 vs 신생아 특례`,
};

export function calcMetadata(slug: string): Metadata {
  const g = calcGuide(slug);
  const title = TITLES[slug] ?? `${g.name} ${CALC_BASE_YEAR}`;
  const url = `${SITE_URL}/calculator/${slug}`;
  return {
    title,
    description: g.description,
    keywords: g.keywords,
    alternates: { canonical: url },
    openGraph: {
      title,
      description: g.description,
      type: "website",
      url,
      siteName: SITE_NAME,
      locale: "ko_KR",
      images: [{ url: `${SITE_URL}/og-default.png`, width: 1200, height: 630, alt: g.name }],
    },
  };
}
