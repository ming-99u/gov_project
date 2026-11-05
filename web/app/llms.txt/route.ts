import { listProgramsForLlms } from "@/lib/db";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL, SIDO_LIST, plainText } from "@/lib/site";

// AI 검색(ChatGPT·Claude·Perplexity 등)이 사이트 구조를 빠르게 파악하도록 하는 안내문 (llmstxt.org 형식)
export const dynamic = "force-dynamic"; // DB 조회 no-store — 응답 Cache-Control 로 CDN 1시간 캐시

const CATEGORIES = ["출산", "육아", "청년", "주거", "창업", "기타복지"];

export async function GET() {
  const programs = await listProgramsForLlms().catch(() => []);
  const lines: string[] = [
    `# ${SITE_NAME}`,
    "",
    `> ${SITE_DESCRIPTION}`,
    "",
    "복지알리미는 공식 정부 사이트가 아니며, 복지로·정부24·K-Startup 등 공공데이터를 모아 매일 갱신합니다.",
    "각 지원사업 페이지는 정부 원문을 바탕으로 대상·지원 내용·신청 방법·신청 기간을 쉬운 말로 정리하고, 원문 링크와 정보 확인일을 함께 제공합니다.",
    "신청은 각 페이지의 공식 사이트 링크에서 합니다.",
    "",
    "## 주요 페이지",
    "",
    `- [전체 지원사업](${SITE_URL}/): 지역·분야별 검색`,
    `- [계산기](${SITE_URL}/calculator): 소득 기준, 실업급여, 육아휴직 급여 등`,
    "",
    "## 분야별",
    "",
    ...CATEGORIES.map((c) => `- [${c === "기타복지" ? "생활·복지" : c} 지원사업](${SITE_URL}/?cat=${encodeURIComponent(c)}&all=1)`),
    "",
    "## 지역별",
    "",
    ...SIDO_LIST.map((s) => `- [${s} 지원사업](${SITE_URL}/region/${encodeURIComponent(s)})`),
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
