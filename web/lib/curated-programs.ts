/**
 * 가이드·비교 상세에 붙는 **실제 지원사업** — programs 테이블을 그때그때 읽는다.
 *
 * 정적 가이드는 "출산 지원사업 모아 보기" 같은 분야 링크만 걸 수 있었다. 그래서 gov_data 가
 * 마감일을 갱신해도 그 페이지에는 반영되지 않았다. 여기서는 curated_pages 의
 * linked_program_slugs(직접 지정) → 낱말(keywords) → category_tags(분야) 순으로 programs 를
 * 조회해 제목·모집상태(마감 D-day)·마감일·링크를 최신으로 보여준다.
 *
 * 분야만 쓰면 '기타복지' 칸에 모인 사업(장애인연금·푸드뱅크 등)이 전세대출 비교 같은 페이지에
 * 붙어 관련도가 떨어졌다. 페이지마다 맞는 낱말(curated-tags.ts)을 먼저 걸어
 * 버팀목전세자금대출·아동수당처럼 실제로 관련된 사업이 나오게 한다.
 *
 * DB 에 못 붙으면 빈 배열 — 화면은 분야 링크만 남기고 그대로 뜬다(빌드·마이그레이션 전).
 */
import { publicDb } from "./supabase";
import { VISIBLE_STATUS } from "./program-status";
import { daysUntil, deadlineEnd } from "./deadline";
import { withoutMergedDuplicates } from "./duplicates";
import { uniqTags as uniq } from "./curated-tags";

// 분야·낱말 집합은 curated-tags.ts 가 소유한다 (시드 생성 스크립트도 같은 규칙을 쓴다)
export { guideCategoryTags, compareCategoryTags, guideMatchKeywords, compareMatchKeywords } from "./curated-tags";

export interface CuratedProgram {
  id: string;
  name: string;
  category: string;
  summary: string;
  /** 화면용 마감 문구 — "상시 신청 가능" · "11월 30일까지" (공고 원문 문장이 들어올 수 있어 길다) */
  deadlineText: string;
  /** 목록 배지용 짧은 문구 — "D-3" · "상시" · "12월 31일까지" (원문 문장은 쓰지 않는다) */
  deadlineBadge: string;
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
  region?: string | null;
  district?: string | null;
}

const COLUMNS = "id,name,category,summary,amount,deadline,application_end,slug,status,url,region,district";
// 마감 정리가 내려 둔 글(status='expired')은 걸지 않는다
const VISIBLE = VISIBLE_STATUS;

/**
 * 목록 배지용 짧은 마감 문구.
 *
 * deadlineText 는 마감일을 못 읽으면 **공고 원문 마감 문장**을 그대로 쓴다
 * ("잔금지급일과 전입일 중 빠른 날부터 3개월 이내"). 휴대폰 목록에서 그 문장이
 * 제목 자리를 밀어내 사업명이 사라지므로, 배지에는 짧은 라벨만 쓴다.
 * 원문은 배지의 title·aria-label 로만 남긴다.
 */
export function shortDeadlineLabel(days: number | null, end: string | null, deadlineText: string): string {
  if (days === null) return deadlineText.includes("상시") ? "상시" : "마감일 확인";
  if (days < 0) return "마감";
  if (days === 0) return "오늘 마감";
  if (days <= 7) return `D-${days}`;
  return end ? `${end.slice(5, 7)}월 ${end.slice(8, 10)}일까지` : `D-${days}`;
}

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
    deadlineBadge: shortDeadlineLabel(days, end, deadlineText),
    days,
    dday: days === null ? "상시" : days < 0 ? "마감" : days === 0 ? "오늘 마감" : `D-${days}`,
    href: row.slug ? `/post/${encodeURIComponent(row.slug)}` : (row.url ?? ""),
  };
}

interface Query {
  slugs?: string[];
  categories?: string[];
  /** 이름·요약에서 찾을 낱말 — 분야만으로는 안 걸리는 사업을 잡는다 */
  keywords?: string[];
  limit?: number;
}

async function select(query: Query, limit: number): Promise<ProgramRow[]> {
  let q = publicDb().from("programs").select(COLUMNS).in("status", VISIBLE);
  if (query.slugs?.length) q = q.in("slug", query.slugs);
  else if (query.categories?.length) q = q.in("category", query.categories);
  else return [];
  const { data, error } = await q.limit(limit);
  if (error) throw new Error(error.message);
  // 같은 제도를 두 번 공개한 글은 비교표에서 뺀다 (2026-12-10 점검 — lib/duplicates.ts)
  return withoutMergedDuplicates((data ?? []) as unknown as ProgramRow[]);
}

/** 이름·요약에 낱말이 들어간 사업 — '버팀목'·'아동수당'처럼 분야로는 안 잡히는 것 */
async function selectByKeywords(keywords: string[], limit: number): Promise<ProgramRow[]> {
  const terms = keywords
    .map((k) => k.replace(/[(),%"\\]/g, "").trim())
    .filter((k) => k.length >= 2)
    .slice(0, 6);
  if (!terms.length) return [];
  const or = terms.map((k) => `name.ilike.%${k}%,summary.ilike.%${k}%`).join(",");
  const { data, error } = await publicDb().from("programs").select(COLUMNS).in("status", VISIBLE).or(or).limit(limit);
  if (error) throw new Error(error.message);
  return withoutMergedDuplicates((data ?? []) as unknown as ProgramRow[]);
}

/** 마감 가까운 순 (상시·일정 미정은 뒤) */
function byDeadline(rows: ProgramRow[]): ProgramRow[] {
  return [...rows].sort((a, b) => {
    const ea = deadlineEnd(a.application_end, a.deadline) ?? "9999-12-31";
    const eb = deadlineEnd(b.application_end, b.deadline) ?? "9999-12-31";
    return ea.localeCompare(eb);
  });
}

/** 지역별 비교 허브의 표 한 줄 */
export interface RegionalProgram {
  id: string;
  name: string;
  /** 지역 표시 — "부산 남구" / "경기" (전국은 빼고 센다) */
  region: string;
  amount: string;
  summary: string;
  deadlineBadge: string;
  days: number | null;
  href: string;
}

/**
 * 같은 제도를 지역별로 모은 목록 (/compare/regional/[hub]).
 * 이름·요약에 낱말이 걸리는 공개 글을 넉넉히 받아 지역별로 묶고, 마감이 지난 건 뺀다.
 * 시·도 순서는 이름순 — 표에서 지역이 흩어지지 않게 한다.
 */
export async function listRegionalPrograms(keywords: string[], limit = 60): Promise<RegionalProgram[]> {
  const rows = await selectByKeywords(keywords, Math.max(10, Math.min(limit * 2, 200)));
  const out: RegionalProgram[] = [];
  for (const row of rows) {
    const item = toCuratedProgram(row);
    if (!item || (item.days !== null && item.days < 0)) continue;
    const sido = (row.region ?? "").trim();
    if (!sido || sido === "전국") continue; // 지역 비교표에 '전국'은 넣지 않는다
    const district = (row.district ?? "").trim();
    out.push({
      id: item.id,
      name: item.name,
      region: district && !sido.includes(district) ? `${sido} ${district}` : sido,
      amount: (row.amount ?? "").trim(),
      summary: item.summary,
      deadlineBadge: item.deadlineBadge,
      days: item.days,
      href: item.href,
    });
  }
  return out
    .sort((a, b) => a.region.localeCompare(b.region, "ko"))
    .slice(0, limit);
}

/**
 * 연결 지원사업 — 직접 지정(slug) → 낱말(keywords) → 분야(category) 순으로 채운다.
 * 마감이 지난 건 빼고, 마감 가까운 순(상시는 뒤)으로 정렬.
 *
 * 분야는 '기타복지'처럼 넓은 칸에 온갖 사업이 모여 있어, 낱말 단서가 있는 페이지에서는
 * 기타복지 분야 조회를 쓰지 않는다 (장애인연금·푸드뱅크가 전세대출 비교에 붙던 문제).
 */
export async function listCuratedPrograms(query: Query): Promise<CuratedProgram[]> {
  const limit = Math.max(1, Math.min(query.limit ?? 6, 12));
  const slugs = uniq(query.slugs ?? []).slice(0, 30);
  const categories = uniq(query.categories ?? []);
  const keywords = uniq(query.keywords ?? []).slice(0, 8);

  // 우선순위 묶음 — 앞 묶음부터 채우고, 모자라면 다음 묶음으로 내려간다.
  // 묶음마다 따로 잃어 본다: 낱말 조회가 실패해도 분야 조회로 화면은 채워진다 (반대로도).
  const safe = async (run: () => Promise<ProgramRow[]>): Promise<ProgramRow[]> => {
    try {
      return await run();
    } catch (err) {
      console.warn("[curated] 연결 지원사업 조회 실패:", (err as Error)?.message ?? err);
      return [];
    }
  };
  const groups: ProgramRow[][] = [];
  if (slugs.length) {
    const order = new Map(slugs.map((s, i) => [s, i]));
    const picked = await safe(() => select({ slugs }, Math.min(slugs.length, 30)));
    groups.push(picked.sort((a, b) => (order.get(a.slug ?? "") ?? 99) - (order.get(b.slug ?? "") ?? 99)));
  }
  if (keywords.length) groups.push(byDeadline(await safe(() => selectByKeywords(keywords, limit * 3))));
  // '기타복지'는 온갖 사업이 모인 칸이라, 낱말 단서가 있으면 분야 조회에서 뺀다
  const cats = keywords.length ? categories.filter((c) => c !== "기타복지") : categories;
  if (cats.length) groups.push(byDeadline(await safe(() => select({ categories: cats }, limit * 3))));

  const seen = new Set<string>();
  const out: CuratedProgram[] = [];
  for (const row of groups.flat()) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    const item = toCuratedProgram(row);
    if (!item || (item.days !== null && item.days < 0)) continue; // 마감된 사업은 걸지 않는다
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}
