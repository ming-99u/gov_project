import { listProgramsForLlms } from "@/lib/db";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import { programLine } from "@/lib/llms-programs";

/**
 * /llms-full.txt — 공개된 지원사업 전부를 한 줄씩.
 *
 * 2026-12-14 분할: 예전 `/llms.txt` 가 공개 글 607건을 그대로 실어 377KB·링크 1,148개가 됐다.
 * 모델이 통째로 읽기엔 너무 크고, 정작 중요한 허브·계산기 안내가 뒤로 밀렸다. llmstxt.org 관례대로
 *   - `/llms.txt`      → 요약·대표 경로·허브 + 마감임박 몇 건
 *   - `/llms-full.txt` → 전수 목록(이 파일)
 * 으로 나눈다. 두 파일의 형식은 lib/llms-programs.ts 한 곳에서 만든다.
 *
 * 배포 때 만들어 두고 그대로 준다(시간 갱신 없음) — 새 글은 매일 재배포에서 들어온다(docs/isr-cache.md).
 */
export const revalidate = false;

export async function GET() {
  const programs = await listProgramsForLlms().catch(() => []);
  const lines: string[] = [
    `# ${SITE_NAME} 지원사업 전체 목록`,
    "",
    `> ${SITE_DESCRIPTION}`,
    "",
    `공개된 지원사업 ${programs.length}건 전부입니다(마감이 지난 글은 빠집니다). 요약·허브는 ${SITE_URL}/llms.txt 에 있습니다.`,
    "각 줄은 `마감일 · 지원 한도 · 지역 · 요약` 순서입니다(마감임박은 끝에 표시).",
    "기계적으로 훑을 때는 목록 JSON API 를 쓰세요 — 한 장 100건, 응답의 offset 으로 다음 장을 받습니다.",
    `- ${SITE_URL}/api/programs?pageSize=100&offset=0`,
    `- 분야·지역 필터(한글 값은 퍼센트 인코딩): ${SITE_URL}/api/programs?cat=%EC%A3%BC%EA%B1%B0&region=%EC%84%9C%EC%9A%B8&pageSize=100`,
    "",
    ...programs.map((p) => programLine(p, SITE_URL)),
    "",
    `사이트맵: ${SITE_URL}/sitemap.xml`,
  ];
  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "s-maxage=3600, stale-while-revalidate=86400" },
  });
}
