/**
 * 가이드·비교 상세에 붙는 **실제 지원사업** — programs 테이블을 그때그때 읽는다.
 *
 * 정적 가이드는 "출산 지원사업 모아 보기" 같은 분야 링크만 걸 수 있었다. 그래서 gov_data 가
 * 마감일을 갱신해도 그 페이지에는 반영되지 않았다. 여기서는 curated_pages 의
 * linked_program_slugs(직접 지정) → category_tags(분야) 순으로 programs 를 조회해
 * 제목·모집상태(마감 D-day)·마감일·링크를 최신으로 보여준다.
 *
 * DB 에 못 붙으면 빈 배열 — 화면은 분야 링크만 남기고 그대로 뜬다(빌드·마이그레이션 전).
 */
import { publicDb } from "./supabase";
import { daysUntil, deadlineEnd } from "./deadline";
import { uniqTags as uniq } from "./curated-tags";

// 분야 짐작은 curated-tags.ts 가 소유한다 (시드 생성 스크립트도 같은 규칙을 쓴다)
export { guideCategoryTags, compareCategoryTags } from "./curated-tags";

export interface CuratedProgram {
  id: string;
  name: string;
  category: string;
  summary: string;
  /** 화면용 마감 문구 — "상시 신청 가능" · "11월 30일까지" */
  deadlineText: string;
  /** 남은 날(모르면 null) */
  days: number | null;
  /** "D-3" · "상시" · "오늘 마감" */
  dday: string;
  href: string;
}

interface ProgramRow {
  id: string;
  name: string | null;
  category: string | null;
  summary: string | null;
  amount: string | null;
  deadline: string | null;
  application_end: string | null;
  slug: string | null;
  status: string | null;
  url: string | null;
}

const COLUMNS = "id,name,category,summary,amount,deadline,application_end,slug,status,url";
const VISIBLE = ["published", "draft"];

function toCuratedProgram(row: ProgramRow): CuratedProgram | null {
  if (!row.id || !row.name) return null;
  const end = deadlineEnd(row.application_end, row.deadline);
  const days = end ? daysUntil(end) : null;
  const deadlineText = !end
    ? (row.deadline ?? "").includes("상시") || !(row.deadline ?? "").trim()
      ? "상시 신청 가능"
      : row.deadline!.trim()
    : days === null
      ? "일정 확인 필요"
      : days < 0
        ? "마감"
        : days === 0
          ? "오늘 마감"
          : `${end.slice(5, 7)}월 ${end.slice(8, 10)}일까지`;
  return {
    id: row.id,
    name: row.name,
    category: row.category ?? "",
    summary: row.summary ?? "",
    deadlineText,
    days,
    dday: days === null ? "상시" : days < 0 ? "마감" : days === 0 ? "오늘 마감" : `D-${days}`,
    href: row.slug ? `/post/${encodeURIComponent(row.slug)}` : (row.url ?? ""),
  };
}

interface Query {
  slugs?: string[];
  categories?: string[];
  limit?: number;
}

async function select(query: Query, limit: number): Promise<ProgramRow[]> {
  let q = publicDb().from("programs").select(COLUMNS).in("status", VISIBLE);
  if (query.slugs?.length) q = q.in("slug", query.slugs);
  else if (query.categories?.length) q = q.in("category", query.categories);
  else return [];
  const { data, error } = await q.limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as ProgramRow[];
}

/**
 * 연결 지원사업 — 직접 지정(slug)을 먼저, 모자라면 분야로 채운다.
 * 마감이 지난 건 빼고, 마감 가까운 순(상시는 뒤)으로 정렬.
 */
export async function listCuratedPrograms(query: Query): Promise<CuratedProgram[]> {
  const limit = Math.max(1, Math.min(query.limit ?? 6, 12));
  const slugs = uniq(query.slugs ?? []).slice(0, 30);
  const categories = uniq(query.categories ?? []);
  let rows: ProgramRow[] = [];
  try {
    if (slugs.length) rows = await select({ slugs }, slugs.length);
    if (rows.length < limit && categories.length) {
      const have = new Set(rows.map((r) => r.id));
      const more = await select({ categories }, limit * 3);
      rows = rows.concat(more.filter((r) => !have.has(r.id)));
    }
  } catch (err) {
    console.warn("[curated] 연결 지원사업 조회 실패:", (err as Error)?.message ?? err);
    return [];
  }

  const bySlug = new Map(rows.map((r) => [r.slug ?? "", r]));
  const ordered = slugs.length
    ? [...slugs.map((s) => bySlug.get(s)).filter((r): r is ProgramRow => !!r), ...rows.filter((r) => !slugs.includes(r.slug ?? ""))]
    : [...rows].sort((a, b) => {
        const ea = deadlineEnd(a.application_end, a.deadline) ?? "9999-12-31";
        const eb = deadlineEnd(b.application_end, b.deadline) ?? "9999-12-31";
        return ea.localeCompare(eb);
      });

  const seen = new Set<string>();
  const out: CuratedProgram[] = [];
  for (const row of ordered) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    const item = toCuratedProgram(row);
    if (!item || (item.days !== null && item.days < 0)) continue; // 마감된 사업은 걸지 않는다
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}
