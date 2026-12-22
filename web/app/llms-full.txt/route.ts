import { listProgramsForLlms } from "@/lib/db";
import { llmsFullIndexLines } from "@/lib/llms-full";
import { SITE_URL } from "@/lib/site";

/**
 * `/llms-full.txt` — 공개된 지원사업 전체 목록의 **목차(인덱스)** (2026-12-22 분할).
 *
 * 2026-12-22 실측 486,806B(317,705자) — 하루 30건이면 +19KB 라 곧 500KB 를 넘을 예정이었다.
 * 공개 글을 300건 안팎씩 `/llms-full-1.txt`, `/llms-full-2.txt` … 로 나누고(주소는 next.config.js 의
 * rewrite → `app/api/llms-full/[part]/route.ts`), 이 파일은 각 파일의 번호·범위·주소만 안내한다.
 * 형식은 lib/llms-full.ts 한 곳에서 만든다.
 *
 * 배포 때 만들어 두고 그대로 준다(시간 갱신 없음) — 새 글은 매일 재배포에서 들어온다(docs/isr-cache.md).
 */
export const revalidate = false;

export async function GET() {
  const programs = await listProgramsForLlms().catch(() => []);
  const lines = llmsFullIndexLines(programs.length, SITE_URL);
  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "s-maxage=3600, stale-while-revalidate=86400" },
  });
}
