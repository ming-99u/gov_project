/**
 * 계산기 결과 → \"방금 조건으로 확인해 볼 만한 지원사업 · 준비서류\".
 *
 * 계산기마다 lib/calc-guides.ts 의 relatedCategories(분야)를 쓰고, programs 에서 **지금 접수 중인** 사업만
 * 마감 임박 순으로 3건 골라 카드로 만든다(네 사이트 공통 "계산 결과 → 지금 신청 가능한 3건"). 그 분야에 접수 중인 글이 3건보다
 * 적으면(지자체 사업이 몰린 시기 등) 전체 접수 중 사업으로 모자란 수를 채워 카드가 1~2장만 남지 않게 한다.
 * 준비서류는 그 사업의 checklist_docs → guide.documents → 원문(대상·요약)에 적힌 서류 이름 순으로 채운다
 * (lib/detail-blocks.ts).
 *
 * 서버 컴포넌트(계산기 page.tsx)에서만 쓴다. 계산기 클라이언트 컴포넌트에는 결과 값만 prop 으로 넘긴다.
 */
import { calcGuide } from "./calc-guides";
import { listOpenPrograms, listOpenProgramsByCategories, listOpenProgramsByKeywords, type ProgramRow } from "./db";
import { deadlineDisplay } from "./deadline";
import { resolveDetailBlocks, type CalcNextStep } from "./detail-blocks";
import { parseGuide } from "./program-guide";
import { plainText } from "./site";

/** 지원 내용은 카드 한 줄에 맞게 자른다 — 금액 문장이 길면 첫 문장만 */
function amountLine(raw: string | null | undefined): string {
  const text = plainText(raw ?? "");
  if (!text) return "";
  const cut = text.search(/(?:다|[.!?])\s/);
  const first = cut > 0 ? text.slice(0, cut + 1) : text;
  const line = first.length > 60 ? `${first.slice(0, 59).trim()}…` : first;
  return line;
}

/**
 * 해설에 분야(relatedCategories)가 비어 있는 계산기의 기본 분야.
 * 실업급여·4대보험·퇴직금은 지원사업 분야(육아·출산·청년·주거·창업·기타복지)에 딱 맞는 칸이 없다 —
 * 청년·육아를 억지로 붙이지 않고, 생활·생계 지원(기타복지) 중 지금 접수 중인 것만 보여 준다.
 */
const FALLBACK_CATEGORIES: Record<string, string[]> = {
  unemployment: ["기타복지"],
  "health-insurance": ["기타복지"],
  severance: ["기타복지"],
};

/**
 * 지금 접수 중인 사업 카드 — 분야로 먼저 고르고, 모자라면 전체에서 채운다.
 * 계산기 결과 아래(lib/calc-next-steps.ts)와 서식 다운로드 안내(/post/[slug]/download)가 함께 쓴다.
 */
export async function loadOpenProgramCards(args: {
  categories: string[];
  excludeSlugs?: string[];
  limit?: number;
}): Promise<CalcNextStep[]> {
  const limit = args.limit ?? 4;
  const exclude = args.excludeSlugs ?? [];
  const rows: ProgramRow[] =
    args.categories.length > 0
      ? await listOpenProgramsByCategories(args.categories, limit + exclude.length).catch(() => [])
      : [];
  const keep = rows.filter((r) => r.slug && !exclude.includes(r.slug)).slice(0, limit);
  // 분야에 접수 중인 글이 모자라면 전체에서 채운다 — 카드가 0~1장만 남으면 '이어지는 동선'이 끊긴다
  if (keep.length < Math.min(3, limit)) {
    const seen = [...exclude, ...keep.map((r) => r.slug).filter((s): s is string => Boolean(s))];
    const extra = await listOpenPrograms(limit - keep.length, seen).catch(() => []);
    keep.push(...extra);
  }
  return keep.map(toCard);
}

export async function loadCalcNextSteps(slug: string, limit = 3): Promise<CalcNextStep[]> {
  let categories: string[] = [];
  let keywords: string[] = [];
  try {
    const guide = calcGuide(slug);
    categories = guide.relatedCategories;
    keywords = guide.relatedKeywords ?? [];
  } catch {
    return []; // 해설이 없는 계산기 — 연결할 분야를 모르면 섹션을 내지 않는다
  }
  if (!categories.length) categories = FALLBACK_CATEGORIES[slug] ?? [];

  // 1순위: 계산기와 이름으로 직접 이어지는 제도 (실업급여 → 국민취업지원제도·조기재취업수당·내일배움카드).
  // 예전에는 분야(기타복지)로만 골라 실업급여를 계산한 사람에게 장애인연금 같은 다른 글이 먼저 나왔다.
  const picked: ProgramRow[] = keywords.length
    ? await listOpenProgramsByKeywords(keywords, limit).catch(() => [])
    : [];
  const pickedSlugs = picked.map((r) => r.slug).filter((s): s is string => Boolean(s));
  const remaining = limit - picked.length;
  const rest = remaining > 0
    ? await loadOpenProgramCards({ categories, limit: remaining, excludeSlugs: pickedSlugs })
    : [];
  return [...picked.map(toCard), ...rest].slice(0, limit);
}

/** DB 행 → 카드 (마감·금액 한 줄·준비서류 3개) */
function toCard(row: ProgramRow): CalcNextStep {
  const dl = deadlineDisplay(row.deadline, row.application_end ?? null);
  const blocks = resolveDetailBlocks(
    {
      ...row,
      target: row.target,
      summary: row.summary,
    },
    parseGuide(row.guide)
  );
  return {
    slug: row.slug ?? "",
    name: row.name,
    category: row.category ?? "",
    amount: amountLine(row.amount),
    deadlineText: dl.text,
    dday: dl.dday,
    closed: dl.closed,
    docs: blocks.docs.slice(0, 3),
  } satisfies CalcNextStep;
}
