/**
 * 큐레이션 페이지(curated_pages) 읽기 — /guide · /compare 본문을 DB 에서 최신으로 받아 온다.
 *
 * 원칙
 *  - DB 가 정답이고, 정적 데이터(web/lib/guides.ts·lib/compares.ts)는 **fallback** 이다.
 *    마이그레이션(020)·시드 전이거나 빌드처럼 DB 환경변수가 없는 곳에서는 정적 데이터로 그대로 뜬다.
 *  - DB 행이 조금 깨져 있어도 페이지를 죽이지 않는다. 규격에 못 미치는 행은 건너뛰고 정적 데이터를 쓴다.
 *  - 모양(payload)은 lib/guides.ts 의 SituationGuide, lib/compares.ts 의 ComparePage 와 같다 — 화면 코드는 둘을 구분하지 않는다.
 *  - kind='calc_rule' 은 계산기 법정 수치다(lib/calc-config.ts 가 읽는다). 화면 본문이 아니라 payload 만 쓴다.
 */
import { publicDb } from "./supabase";
import type { SituationGuide } from "./guides";
import type { ComparePage } from "./compares";

export type CuratedKind = "guide" | "compare" | "calc_rule";

export interface CuratedRow {
  kind: CuratedKind;
  slug: string;
  title: string | null;
  short: string | null;
  description: string | null;
  keywords: string[] | null;
  payload: Record<string, unknown> | null;
  linked_program_slugs: string[] | null;
  category_tags: string[] | null;
  source_urls: string[] | null;
  verified_at: string | null;
  status: string | null;
}

const CURATED_COLUMNS =
  "kind,slug,title,short,description,keywords,payload,linked_program_slugs,category_tags,source_urls,verified_at,status";

/**
 * 공개(published) 큐레이션 행. 표가 없거나 DB 에 못 붙으면 빈 배열을 준다 — 호출 쪽은 정적 데이터로 넘어간다.
 * publicDb() 라 5분 캐시(tags: programs)를 함께 쓴다.
 */
export async function listCuratedRows(kind: CuratedKind): Promise<CuratedRow[]> {
  try {
    const { data, error } = await publicDb()
      .from("curated_pages")
      .select(CURATED_COLUMNS)
      .eq("kind", kind)
      .eq("status", "published")
      .order("slug", { ascending: true })
      .limit(200);
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as CuratedRow[];
  } catch (err) {
    // 빌드(환경변수 없음)·마이그레이션 전·일시 장애 — 정적 데이터로 간다. 화면은 그대로 뜬다.
    console.warn(`[curated] ${kind} DB 조회 실패 — 정적 데이터로 대체:`, (err as Error)?.message ?? err);
    return [];
  }
}

// ── 값 다듬기 (DB 의 jsonb 는 무엇이든 들어올 수 있다) ──────────────

const text = (v: unknown, max = 600): string => (typeof v === "string" ? v.trim().slice(0, max) : "");

function textList(v: unknown, max = 20, each = 300): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
    .map((x) => x.trim().slice(0, each))
    .slice(0, max);
}

function record(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function link(v: unknown): { href: string; label: string } | null {
  const o = record(v);
  const href = text(o.href, 300);
  const label = text(o.label, 120);
  if (!href.startsWith("/") && !/^https:\/\//.test(href)) return null;
  return label ? { href, label } : null;
}

function links(v: unknown, max = 12): { href: string; label: string }[] {
  if (!Array.isArray(v)) return [];
  return v.map(link).filter((x): x is { href: string; label: string } => x !== null).slice(0, max);
}

function noteLinks(v: unknown, max = 8): { href: string; label: string; note: string }[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((x) => {
      const l = link(x);
      return l ? { ...l, note: text(record(x).note, 200) } : null;
    })
    .filter((x): x is { href: string; label: string; note: string } => x !== null)
    .slice(0, max);
}

function faqs(v: unknown, max = 12): { q: string; a: string }[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((x) => ({ q: text(record(x).q, 200), a: text(record(x).a, 1200) }))
    .filter((f) => f.q && f.a)
    .slice(0, max);
}

const color = (v: unknown, fallback = "#3569E8"): string =>
  typeof v === "string" && /^#[0-9A-Fa-f]{6}$/.test(v) ? v : fallback;

/** 분야 이름만 남긴다 (DB category_tags 가 이상해도 화면 쪽 쿼리에 그대로 들어가지 않게) */
const KNOWN_CATEGORIES = new Set(["출산", "육아", "청년", "주거", "창업", "기타복지"]);

function categoryTags(row: CuratedRow): string[] {
  return textList(row.category_tags, 6, 10).filter((c) => KNOWN_CATEGORIES.has(c));
}

/** https 주소만 (공식 출처 링크) */
function sourceUrls(row: CuratedRow): string[] {
  return textList(row.source_urls, 8, 400).filter((u) => /^https:\/\//.test(u));
}

// ── 행 → 페이지 ────────────────────────────────────────────

/** DB 행 하나를 상황별 가이드로. 필수 칸(단계·계산기·FAQ·공식 링크)이 없으면 null — 정적 데이터를 쓴다 */
export function rowToGuide(row: CuratedRow): SituationGuide | null {
  try {
    const p = record(row.payload);
    const steps = Array.isArray(p.steps)
      ? p.steps
          .map((s) => ({ phase: text(record(s).phase, 200), items: textList(record(s).items, 12, 600) }))
          .filter((s) => s.phase && s.items.length > 0)
          .slice(0, 12)
      : [];
    const official = link(p.official);
    const calculators = links(p.calculators);
    const faqList = faqs(p.faqs);
    if (!steps.length || !official || !calculators.length || !faqList.length) return null;
    if (!row.slug || !row.title) return null;

    return {
      slug: row.slug,
      title: text(row.title, 160),
      short: text(row.short, 200),
      description: text(row.description, 300),
      keywords: textList(row.keywords, 12, 60),
      who: textList(p.who, 6, 200),
      intro: text(p.intro, 2000),
      steps,
      documents: textList(p.documents, 12, 300),
      calculators,
      compares: links(p.compares),
      programs: noteLinks(p.programs),
      faqs: faqList,
      official,
      updatedAt: text(row.verified_at, 10),
      color: color(p.color),
      programSlugs: textList(row.linked_program_slugs, 30, 120),
      categoryTags: categoryTags(row),
      sourceUrls: sourceUrls(row),
    };
  } catch (err) {
    console.warn(`[curated] 가이드 행을 읽지 못함 (${row.slug}):`, (err as Error)?.message ?? err);
    return null;
  }
}

/** DB 행 하나를 제도 비교로. 비교표(3칸)·중복수혜·상황별 선택이 없으면 null */
export function rowToCompare(row: CuratedRow): ComparePage | null {
  try {
    const p = record(row.payload);
    const table = record(p.table);
    const head = textList(table.head, 3, 80);
    const rows = Array.isArray(table.rows)
      ? table.rows
          .map((r) => textList(r, 3, 400))
          .filter((r) => r.length === 3)
          .slice(0, 20)
      : [];
    const a = record(p.a);
    const b = record(p.b);
    const official = link(p.official);
    const faqList = faqs(p.faqs);
    const overlap = record(p.overlap);
    const choose = Array.isArray(p.choose)
      ? p.choose
          .map((c) => ({ when: text(record(c).when, 200), pick: text(record(c).pick, 300) }))
          .filter((c) => c.when && c.pick)
          .slice(0, 8)
      : [];
    if (head.length !== 3 || !rows.length || !official || !faqList.length) return null;
    if (!text(a.name, 120) || !text(b.name, 120) || !row.slug || !row.title) return null;

    return {
      slug: row.slug,
      title: text(row.title, 180),
      short: text(row.short, 200),
      description: text(row.description, 300),
      keywords: textList(row.keywords, 12, 60),
      intro: text(p.intro, 2000),
      a: {
        name: text(a.name, 120),
        href: link({ href: a.href, label: "a" })?.href ?? "",
        summary: text(a.summary, 800),
      },
      b: {
        name: text(b.name, 120),
        href: link({ href: b.href, label: "b" })?.href ?? "",
        summary: text(b.summary, 800),
      },
      verdict: text(p.verdict, 1000),
      table: { head: [head[0], head[1], head[2]], rows: rows.map((r) => [r[0], r[1], r[2]] as [string, string, string]) },
      overlap: {
        title: text(overlap.title, 120) || "중복 수혜",
        points: textList(overlap.points, 8, 600),
      },
      choose,
      calculators: links(p.calculators),
      guides: links(p.guides),
      faqs: faqList,
      official,
      updatedAt: text(row.verified_at, 10),
      color: color(p.color),
      programSlugs: textList(row.linked_program_slugs, 30, 120),
      categoryTags: categoryTags(row),
      sourceUrls: sourceUrls(row),
    };
  } catch (err) {
    console.warn(`[curated] 비교 행을 읽지 못함 (${row.slug}):`, (err as Error)?.message ?? err);
    return null;
  }
}

/** DB 에서 읽은 가이드 전부 (없으면 빈 배열) */
export async function guidesFromDb(): Promise<SituationGuide[]> {
  const rows = await listCuratedRows("guide");
  return rows.map(rowToGuide).filter((g): g is SituationGuide => g !== null);
}

/** DB 에서 읽은 비교 전부 (없으면 빈 배열) */
export async function comparesFromDb(): Promise<ComparePage[]> {
  const rows = await listCuratedRows("compare");
  return rows.map(rowToCompare).filter((c): c is ComparePage => c !== null);
}

// ── 정적 데이터와 합치기 ────────────────────────────────────
// 정적 순서(사람이 정한 노출 순서)를 지키고, 같은 slug 는 DB 행이 이긴다. DB 에만 있는 새 slug 는 뒤에 붙는다.

export function mergeGuides(base: SituationGuide[], fromDb: SituationGuide[]): SituationGuide[] {
  const bySlug = new Map(fromDb.map((g) => [g.slug, g]));
  const merged = base.map((g) => mergeOne(g, bySlug.get(g.slug)));
  const known = new Set(base.map((g) => g.slug));
  for (const g of fromDb) if (!known.has(g.slug)) merged.push(g);
  return merged;
}

export function mergeCompares(base: ComparePage[], fromDb: ComparePage[]): ComparePage[] {
  const bySlug = new Map(fromDb.map((c) => [c.slug, c]));
  const merged = base.map((c) => mergeOne(c, bySlug.get(c.slug)));
  const known = new Set(base.map((c) => c.slug));
  for (const c of fromDb) if (!known.has(c.slug)) merged.push(c);
  return merged;
}

function mergeOne<T extends { updatedAt: string }>(base: T, fromDb: T | undefined): T {
  if (!fromDb) return base;
  // DB 에 확인일이 비어 있으면 정적 데이터의 확인일을 남긴다 (빈 날짜를 화면에 쓰지 않게)
  return { ...base, ...fromDb, updatedAt: fromDb.updatedAt || base.updatedAt };
}
