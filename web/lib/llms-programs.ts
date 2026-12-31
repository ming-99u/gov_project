/**
 * llms.txt 계열이 함께 쓰는 지원사업 한 줄 형식.
 *
 * 2026-12-14: `/llms.txt` 가 377KB·1,148링크로 커져 모델이 한 번에 읽기 어려웠다.
 * `/llms.txt` 는 요약·허브·마감임박 몇 건만 두고, **전체 목록은 `/llms-full.txt`** 로 옮겼다.
 * 두 파일이 같은 형식을 쓰도록 줄 만드는 코드는 여기 한 곳에 둔다(lib/recommend.ts 와 같은 이유).
 */
import { daysUntil, deadlineEnd } from "./deadline";
import { plainText } from "./site";

/** 분야별로 함께 보면 좋은 계산기 — 사업 줄 끝에 붙인다 */
export const CATEGORY_TOOL: Record<string, { href: string; label: string }> = {
  주거: { href: "/calculator/jeonse-loan", label: "전세대출 한도·이자 계산기" },
  출산: { href: "/calculator/welfare", label: "복지 자격 진단" },
  육아: { href: "/calculator/parental-leave", label: "육아휴직 급여 계산기" },
  청년: { href: "/calculator/welfare", label: "복지 자격 진단" },
  창업: { href: "/calculator/earned-income", label: "근로·자녀장려금 계산기" },
};

/** llms.txt 가 읽는 행에서 쓰는 칸만 */
export interface LlmsProgram {
  slug: string;
  name: string;
  category?: string | null;
  region?: string | null;
  district?: string | null;
  summary?: string | null;
  amount?: string | null;
  deadline?: string | null;
  application_end?: string | null;
}

/** 마감일 — 없으면 null(상시·기간 미상) */
export function programEnd(p: LlmsProgram): string | null {
  return deadlineEnd(p.application_end, p.deadline);
}

/** 마감임박(7일 이내, 오늘 포함) 인가 */
export function isClosingSoon(p: LlmsProgram, now: Date = new Date()): boolean {
  const end = programEnd(p);
  if (!end) return false;
  const days = daysUntil(end, now);
  return days >= 0 && days <= 7;
}

/**
 * 최근 올라온·갱신된 지원사업 — 이미 마감임박 목록에 실은 글(slug)은 빼고 앞에서 `limit` 건.
 * `listProgramsForLlms` 가 collected_at 내림차순(최신 수집 먼저)으로 돌려주므로 그 순서를 그대로 쓴다.
 * 2026-12-29: 마감임박 20건이 차면 최근 올라온 글이 한 건도 llms.txt 에 안 실리던 문제를 막는다.
 * 2026-12-31: 하루 신규 상한 30건을 다 덮도록 기본 상한을 40건으로 둔다(호출부도 40).
 */
export function recentPrograms<T extends LlmsProgram>(
  programs: T[],
  exclude: Iterable<string> = [],
  limit = 40,
): T[] {
  const shown = new Set(exclude);
  const out: T[] = [];
  for (const p of programs) {
    if (out.length >= limit) break;
    if (shown.has(p.slug)) continue;
    out.push(p);
  }
  return out;
}

/**
 * 한 줄: `- [이름](상세) : 마감 · 지원 한도 · 지역 · 요약 · 함께: 계산기`
 * 지원 한도는 문장인 경우가 많아 문장이 끝나는 곳에서 자른다 — 40자에서 뚝 자르면 읽히지 않는다.
 */
export function programLine(p: LlmsProgram, siteUrl: string): string {
  const where = [p.region, p.district].filter((v) => v && v !== "전국").join(" ") || "전국";
  const desc = plainText(p.summary) || `${p.category ?? ""} 지원사업`;
  const name = p.name.replace(/\[/g, "(").replace(/\]/g, ")");
  const end = programEnd(p);
  const when = end ? `${end} 마감` : "상시·기한 확인";
  const rawAmount = plainText(p.amount ?? "").trim();
  const stop = rawAmount.search(/[.。!?]\s/);
  const firstSentence = stop > 0 ? rawAmount.slice(0, stop) : rawAmount;
  const amount = !firstSentence
    ? "공고 확인"
    : firstSentence.length > 40
      ? `${firstSentence.slice(0, 39).trim()}…`
      : firstSentence;
  const status = isClosingSoon(p) ? " · 마감임박" : "";
  const tool = CATEGORY_TOOL[p.category ?? ""];
  const toolLine = tool ? ` · 함께: [${tool.label}](${siteUrl}${tool.href})` : "";
  return `- [${name}](${siteUrl}/post/${encodeURIComponent(p.slug)}): ${when} · 지원 ${amount} · ${where} · ${desc}${status}${toolLine}`;
}
