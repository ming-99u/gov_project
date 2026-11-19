import { countProgramsByDistrict, listProgramsForLlms } from "@/lib/db";
import { CATEGORY_PAGES, SITE_DESCRIPTION, SITE_NAME, SITE_URL, SIDO_LIST, plainText } from "@/lib/site";
import { CALC_GUIDES } from "@/lib/calc-guides";
import { loadGuides } from "@/lib/guides";
import { loadCompares } from "@/lib/compares";
import { GLOSSARY } from "@/lib/glossary";
import { isThinListing } from "@/lib/ad-policy";
import { normalizeSido } from "@/lib/regions";
import { RULES_CHECKED_AT, RULES_YEAR } from "@/lib/calc-rules";

// AI 검색(ChatGPT·Claude·Perplexity 등)이 사이트 구조를 빠르게 파악하도록 하는 안내문 (llmstxt.org 형식)
export const revalidate = 3600; // 1시간마다 새로 만듦


export async function GET() {
  // 가이드·비교는 DB(curated_pages) 우선 — 정적 데이터는 fallback
  const [guides, compares] = await Promise.all([loadGuides(), loadCompares()]);
  const [programs, districts] = await Promise.all([
    listProgramsForLlms().catch(() => []),
    countProgramsByDistrict().catch(() => ({} as Record<string, Record<string, number>>)),
  ]);
  // 색인되는 시군구 허브만 (사이트맵과 같은 기준)
  const hubs = SIDO_LIST.flatMap((sido) => {
    const counts = districts[normalizeSido(sido) ?? sido] ?? {};
    return Object.entries(counts)
      .filter(([name, n]) => name && n > 0 && !isThinListing(n + (counts[""] ?? 0)))
      .map(([name]) => `- [${sido} ${name} 지원사업](${SITE_URL}/region/${encodeURIComponent(sido)}/${encodeURIComponent(name)})`);
  });
  const lines: string[] = [
    `# ${SITE_NAME}`,
    "",
    `> ${SITE_DESCRIPTION}`,
    "",
    "복지알리미는 공식 정부 사이트가 아니며, 복지로·정부24·K-Startup 등 공공데이터를 모아 매일 갱신합니다.",
    "각 지원사업 페이지는 정부 원문을 바탕으로 대상·지원 내용·신청 방법·신청 기간을 쉬운 말로 정리하고, 원문 링크와 정보 확인일을 함께 제공합니다.",
    "신청은 각 페이지의 공식 사이트 링크에서 합니다. 데이터는 매일 자동으로 새로 받고, 각 페이지에 정보 확인일을 표시합니다.",
    `운영: 민간 개인 서비스 (소개: ${SITE_URL}/about, 문의: ${SITE_URL}/contact)`,
    "",
    "## 주요 페이지",
    "",
    `- [전체 지원사업](${SITE_URL}/): 지역·분야별 검색`,
    `- [이번 주 새 지원·마감 임박](${SITE_URL}/latest): 최근 7일 새 공고와 7일 안에 마감하는 지원`,
    `- [상황별 지원 가이드](${SITE_URL}/guide): 신혼·퇴사·전세·청년·육아 상황별 준비서류와 신청 순서`,
    `- [제도 비교](${SITE_URL}/compare): 버팀목 vs 신생아 특례, 실업급여 vs 국민취업지원제도 등 중복 수혜 포함 비교`,
    `- [복지 용어 사전](${SITE_URL}/glossary): ${GLOSSARY.slice(0, 6).map((g) => g.term).join("·")} 등 ${GLOSSARY.length}개, 근거 법령 포함`,
    "",
    `## 생활 계산기 (${RULES_YEAR}년 법정 기준, 최종 확인 ${RULES_CHECKED_AT})`,
    "",
    ...Object.values(CALC_GUIDES).map((g) => `- [${g.name}](${SITE_URL}/calculator/${g.slug}): ${g.description}`),
    "",
    "## 상황별 지원 가이드",
    "",
    ...guides.map((g) => `- [${g.title}](${SITE_URL}/guide/${g.slug}): ${g.short} — ${g.description}`),
    "",
    "## 제도 비교",
    "",
    ...compares.map((c) => `- [${c.title}](${SITE_URL}/compare/${c.slug}): ${c.short} — ${c.description}`),
    "",
    "## 분야별",
    "",
    ...CATEGORY_PAGES.map((c) => `- [${c.label} 지원사업](${SITE_URL}/category/${c.slug}): ${c.intro}`),
    "",
    "## 지역별",
    "",
    ...SIDO_LIST.map((s) => `- [${s} 지원사업](${SITE_URL}/region/${encodeURIComponent(s)})`),
    ...(hubs.length ? ["", "## 시·군·구별", "", ...hubs] : []),
    "",
    "## 지원사업",
    "",
    ...programs.map((p) => {
      const where = [p.region, p.district].filter((v) => v && v !== "전국").join(" ") || "전국";
      const desc = plainText(p.summary) || `${p.category ?? ""} 지원사업`;
      const name = p.name.replace(/\[/g, "(").replace(/\]/g, ")");
      return `- [${name}](${SITE_URL}/post/${encodeURIComponent(p.slug)}): ${where} · ${desc}`;
    }),
    "",
    `사이트맵: ${SITE_URL}/sitemap.xml`,
  ];
  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "s-maxage=3600, stale-while-revalidate=86400" },
  });
}
