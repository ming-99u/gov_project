/**
 * `/llms-full.txt` 분할 — 공개 지원사업을 300건 안팎씩 `/llms-full-1.txt`, `/llms-full-2.txt` … 로 나눈다 (2026-12-22).
 *
 * 2026-12-22 실측: `/llms-full.txt` 가 486,806B(317,705자)로 커졌고 하루 30건이면 +19KB 라 내일 500KB 를 넘길 예정이었다.
 * 500KB 는 모델 컨텍스트·프록시 응답 한도에서 자주 쓰는 기준선이라 미리 나눈다.
 *   · `/llms-full.txt` → 목차(인덱스): 몇 개 파일인지, 각 파일의 번호 범위
 *   · `/llms-full-1.txt` … → 300건씩 나눈 실제 목록. 첫머리에 전체 건수·몇 번째 파일인지·앞/다음 파일 링크
 * 주소는 next.config.js 의 rewrite(`/llms-full-1.txt` → `/api/llms-full/1`)가 잇고,
 * 엣지 캐시 규칙(edge-cache-rules.mjs)이 `/llms-full-\d+\.txt` 를 1시간 캐시한다.
 */
import type { LlmsProgram } from "./llms-programs";
import { programLine } from "./llms-programs";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "./site";

/** 한 파일에 담는 공고 수 — 한 줄이 약 560B 라 300건이면 170KB 안팎 */
export const LLMS_FULL_PAGE_SIZE = 300;

export interface LlmsFullPart {
  /** 1부터 시작하는 파일 번호 */
  part: number;
  /** 전체 목록에서 1부터 세는 시작/끝 순번 */
  start: number;
  end: number;
  count: number;
  href: string;
}

/** 전체 건수 → 파일 목록(번호·범위·주소) */
export function llmsFullParts(
  total: number,
  siteUrl: string = SITE_URL,
  size: number = LLMS_FULL_PAGE_SIZE
): LlmsFullPart[] {
  const pages = Math.ceil(Math.max(0, total) / size);
  return Array.from({ length: pages }, (_, index) => {
    const part = index + 1;
    const start = index * size + 1;
    const end = Math.min(total, (index + 1) * size);
    return { part, start, end, count: end - start + 1, href: `${siteUrl}/llms-full-${part}.txt` };
  });
}

/** `/llms-full.txt` 목차(인덱스) 줄들 */
export function llmsFullIndexLines(
  total: number,
  siteUrl: string = SITE_URL,
  size: number = LLMS_FULL_PAGE_SIZE
): string[] {
  const parts = llmsFullParts(total, siteUrl, size);
  const perLine =
    "각 줄은 `마감일 · 지원 한도 · 지역 · 요약` 순서입니다(마감임박은 끝에 표시).";
  return [
    `# ${SITE_NAME} 지원사업 전체 목록 — 목차`,
    "",
    `> ${SITE_DESCRIPTION}`,
    "",
    `공개된 지원사업 ${total}건을 ${size}건씩 ${parts.length}개 파일로 나눴습니다(마감이 지난 글은 빠집니다).`,
    "한 파일이 500KB 를 넘지 않도록 나눴으니 필요한 파일만 이어서 받으세요.",
    perLine,
    "",
    ...(parts.length
      ? parts.map(
          (p) => `- ${p.part}/${parts.length} · ${p.start}–${p.end}번째 ${p.count}건: ${p.href}`
        )
      : ["아직 공개된 지원사업이 없습니다."]),
    ...(parts.length ? ["", `첫 파일: ${parts[0].href}`] : []),
    "",
    "기계적으로 훑을 때는 목록 JSON API 를 쓰세요 — 한 장 100건, 응답의 offset 으로 다음 장을 받습니다.",
    `- ${siteUrl}/api/programs?pageSize=100&offset=0`,
    `- 분야·지역 필터(한글 값은 퍼센트 인코딩): ${siteUrl}/api/programs?cat=%EC%A3%BC%EA%B1%B0&region=%EC%84%9C%EC%9A%B8&pageSize=100`,
    `- 요약·허브: ${siteUrl}/llms.txt`,
    "",
    `사이트맵: ${siteUrl}/sitemap.xml`,
  ];
}

/** `/llms-full-N.txt` 한 파일의 줄들 — 없는 번호면 null */
export function llmsFullPartLines(
  programs: LlmsProgram[],
  part: number,
  siteUrl: string = SITE_URL,
  size: number = LLMS_FULL_PAGE_SIZE
): string[] | null {
  if (!Number.isInteger(part) || part < 1) return null;
  const parts = llmsFullParts(programs.length, siteUrl, size);
  const current = parts.find((p) => p.part === part);
  if (!current) return null;
  const slice = programs.slice(current.start - 1, current.end);
  const nav = [
    current.part > 1 ? `이전 파일: ${parts[current.part - 2].href}` : "",
    current.part < parts.length ? `다음 파일: ${parts[current.part].href}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const lines: string[] = [
    `# ${SITE_NAME} 지원사업 전체 목록 (${current.part}/${parts.length} · ${current.start}–${current.end}번째 · ${current.count}건)`,
    "",
    `> ${SITE_DESCRIPTION}`,
    "",
    `공개된 지원사업 ${programs.length}건 중 ${current.start}–${current.end}번째 ${current.count}건입니다(마감이 지난 글은 빠집니다).`,
    `목차는 ${siteUrl}/llms-full.txt, 요약·허브는 ${siteUrl}/llms.txt 에 있습니다.`,
    "각 줄은 `마감일 · 지원 한도 · 지역 · 요약` 순서입니다(마감임박은 끝에 표시).",
  ];
  if (nav) lines.push(nav);
  lines.push("", ...slice.map((p) => programLine(p, siteUrl)), "");
  if (nav) lines.push(nav);
  lines.push(`사이트맵: ${siteUrl}/sitemap.xml`);
  return lines;
}
