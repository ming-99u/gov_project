/**
 * 계산기 페이지 metadata — 제목의 연도는 CALC_BASE_YEAR 하나로, 설명은 해설(lib/calc-guides.ts)과 같은 문장.
 */
import type { Metadata } from "next";
import { calcGuide } from "./calc-guides";
import { CALC_BASE_YEAR } from "./seo";
import { SITE_NAME, SITE_URL } from "./site";

/** 검색 결과 제목 — 레이아웃 template 이 " | 복지모아" 를 붙인다 */
const TITLES: Record<string, string> = {
  unemployment: `${CALC_BASE_YEAR} 실업급여 계산기 — 하루 금액·수급 기간·총액`,
  "parental-leave": `${CALC_BASE_YEAR} 육아휴직 급여 계산기 — 월별 금액·6+6 제도`,
  "health-insurance": `${CALC_BASE_YEAR} 건강보험료 계산기 — 4대 보험 본인 부담`,
  severance: `${CALC_BASE_YEAR} 퇴직금 계산기 — 퇴직소득세·실수령액`,
  apartment: `${CALC_BASE_YEAR} 청약 가점 계산기 — 84점 만점 항목별 점수`,
  welfare: `${CALC_BASE_YEAR} 기준 중위소득 계산기 — 복지 자격 진단`,
  "earned-income": `${CALC_BASE_YEAR} 근로장려금 계산기 — 가구유형별 지급액·재산 감액`,
  "basic-pension": `${CALC_BASE_YEAR} 기초연금 모의계산기 — 수급 자격·예상 금액`,
  "jeonse-loan": `${CALC_BASE_YEAR} 전세대출 한도·이자 비교 계산기 — 버팀목 vs 신생아 특례`,
  salary: `${CALC_BASE_YEAR} 연봉 실수령액 계산기 — 4대 보험·소득세 빼고 월급`,
  "weekly-holiday-pay": `${CALC_BASE_YEAR} 주휴수당·알바 월급 계산기 — 최저시급 10,700원`,
  "year-end-tax": `2027 연말정산 환급 예상 계산기 — 2026년 귀속 카드·연금저축·월세`,
};

export function calcMetadata(slug: string): Metadata {
  const g = calcGuide(slug);
  const title = TITLES[slug] ?? `${CALC_BASE_YEAR} ${g.name}`;
  const url = `${SITE_URL}/calculator/${slug}`;
  return {
    title,
    description: g.description,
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
