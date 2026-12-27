/**
 * Supabase 데이터 접근 계층
 *
 * DB는 영문 컬럼(programs / blog_posts / members / alert_settings)을 쓰고,
 * UI 컴포넌트는 아직 Airtable 시절의 한글 키({ id, fields: { 사업명 ... } })를 기대합니다.
 * 그 간극을 이 파일의 매퍼가 흡수합니다. UI를 영문 키로 정리하면 매퍼만 걷어내면 됩니다.
 */
import { cache } from "react";
import { db, publicDb, sanitizeSearchTerm, PUBLIC_REVALIDATE } from "./supabase";
import { countReviewsByProgram } from "./community";
import { DETAIL_STATUS, VISIBLE_STATUS } from "./program-status";
import { normalizeSido, regionalScope, sidoAliases } from "./regions";
import { districtMatches, isSidoWide, sigunguListFor } from "./sigungu";
import { daysUntil, deadlineEnd, isPastEnd, kstToday, openEndFilter } from "./deadline";
import { isMergedDuplicateSlug } from "./duplicates";
import { keywordsOf, rankRecommendations, RECOMMEND_MIN, type RecommendSeed } from "./recommend";
import { freshAtOf, freshCutoff, OPEN_HUB_LIMIT } from "./open-hub";
import type { ConditionKey, Eligibility, Profile } from "./eligibility";
import { ttlCache } from "./ttl-cache";

// 어떤 상태를 보여 주는지는 lib/program-status.ts 가 정한다. 마감 정리가 내린 글(status='expired')은
// VISIBLE_STATUS 에 없으므로 목록·검색·추천·비교·사이트맵에서 자동으로 빠진다.
export { EXPIRED_STATUS, VISIBLE_STATUS, isExpired } from "./program-status";

// ── DB 로우 타입 ────────────────────────────────────────────

export interface ProgramRow {
  id: string;
  name: string;
  category: string | null;
  target: string | null;
  amount: string | null;
  apply_method: string | null;
  deadline: string | null;
  url: string | null;
  content_html: string | null;
  /** 상세 해설 (lib/program-guide.ts 로 걸러서 쓴다) */
  guide?: unknown;
  status: string | null;
  region: string | null;
  district: string | null;
  slug: string | null;
  created_at?: string;
  // MCP(gov-data) 2차 가공 필드 — 옛 데이터에는 없음
  summary?: string | null;
  source?: string | null;
  provider_name?: string | null;
  managing_agency?: string | null;
  contact?: string | null;
  /** 지원 유형 — "현금지급 / 년", "프로그램/서비스(서비스) / 년", "시설ㆍ공간ㆍ보육" 등 출처 표기 */
  benefit_type?: string | null;
  collected_at?: string | null;
  source_updated_at?: string | null;
  application_start?: string | null;
  application_end?: string | null;
  /** 출처 포털 등록일 (YYYY-MM-DD 문자열) */
  registered_at?: string | null;
  /** 마감 정리가 글을 내린 시각 (migration 023, status='expired' 일 때만 값이 있다) */
  deleted_at?: string | null;
  // 상세 페이지 인터랙티브 칸 (migration 022) — 컬럼이 없는 DB 에서는 그냥 undefined 다
  /** 함정·탈락 사유 TOP 3 [{title, detail}] */
  pitfalls?: unknown;
  /** 전년 대비 바뀐 기준 [{item, before, after, note?}] */
  year_changes?: unknown;
  /** 자가진단 문항 (예/아니오) */
  self_check_items?: unknown;
  /** 서류 준비 체크리스트 */
  checklist_docs?: unknown;
  // 자격 요건(elig_*) — 2차 가공이 원문에서 뽑은 값. 자가진단 문항 fallback 에 쓴다
  elig_age_min?: number | null;
  elig_age_max?: number | null;
  elig_income_max?: number | null;
  elig_household_min?: number | null;
  elig_household_max?: number | null;
  elig_regions?: string[] | null;
  elig_requires?: string[] | null;
}

export interface BlogPostRow {
  id: string;
  title: string | null;
  slug: string | null;
  content_html: string | null;
  meta_description: string | null;
  category: string | null;
  amount: string | null;
  target: string | null;
  url: string | null;
  status: string | null;
  blogger_url: string | null;
  program_id: string | null;
  published_at: string | null;
}

// ── UI 어댑터 (영문 로우 → 한글 fields) ──────────────────────

export interface ProgramRecord {
  id: string;
  fields: {
    사업명: string;
    카테고리: string;
    지원대상: string;
    지원금액: string;
    요약?: string;
    신청방법?: string;
    마감일?: string;
    공식URL?: string;
    슬러그?: string;
    시도?: string;
    시군구?: string;
    본문HTML?: string;
    발행상태?: string;
  };
  /** 공개된 회원 후기·꿀팁 수 — 목록 카드의 `후기 N` 배지 (0 이면 배지를 숨긴다) */
  reviewCount?: number;
}

/**
 * 카드 배지용 후기 수 — 공개된 회원 후기·꿀팁 수(lib/community.ts).
 *
 * 서버 렌더(`withReviewCounts`)와 브라우저 실시간 조회(`/api/community/counts`)가 **같은 규칙**을 쓰도록
 * 한곳에 모은다. 둘이 다른 규칙으로 세면 화면이 열리자마자 배지 숫자가 튄다.
 *
 * opts.revalidate — 서버 렌더는 PUBLIC_REVALIDATE(배포 전까지), 실시간 조회는 0(캐시 없음).
 * 집계가 실패해도 예외를 던지지 않는다(그 id 는 0).
 */
export async function countCardReviews(
  programIds: string[],
  opts: { revalidate?: number } = {},
): Promise<Record<string, number>> {
  const ids = Array.from(new Set(programIds.filter(Boolean))).slice(0, 100);
  if (!ids.length) return {};
  const counted = await countReviewsByProgram(ids, opts).catch(() => ({} as Record<string, number>));
  // 요청한 id 는 전부 0 이상으로 돌려줘다(빠진 id = 0 으로 읽힐 수 있지만, 응답 모양을 일정하게)
  const counts: Record<string, number> = {};
  for (const id of ids) counts[id] = counted[id] ?? 0;
  return counts;
}

/**
 * 카드 목록에 회원 후기 수를 붙인다 — 지원사업 id 를 모아 **한 번** 센다(countCardReviews).
 * 집계가 실패해도 목록은 그대로 돌려준다 (배지만 빠지고 화면은 뜬다).
 *
 * 화면은 배포 때 만들어지므로(revalidate = false) 여기 후기 수는 그 뒤로 낡는다. 카드 배지는
 * components/ReviewBadge.tsx 가 /api/community/counts 로 숫자만 다시 받아 덮는다.
 * revalidate 를 넘기지 않으면 후기용 기본값(5분)이 그 화면의 캐시 TTL 을 5분으로 깎는다.
 */
async function withReviewCounts<T extends { id: string }>(records: T[]): Promise<T[]> {
  if (!records.length) return records;
  const counts = await countCardReviews(records.map((r) => r.id), { revalidate: PUBLIC_REVALIDATE });
  return records.map((r) => ({ ...r, reviewCount: counts[r.id] ?? 0 }));
}

export function toProgramRecord(row: ProgramRow): ProgramRecord {
  return {
    id: row.id,
    fields: {
      사업명: row.name ?? "",
      카테고리: row.category ?? "",
      지원대상: row.target ?? "",
      지원금액: row.amount ?? "",
      요약: row.summary ?? undefined,
      신청방법: row.apply_method ?? undefined,
      마감일: row.deadline ?? undefined,
      공식URL: row.url ?? undefined,
      슬러그: row.slug ?? undefined,
      시도: row.region ?? undefined,
      시군구: row.district ?? undefined,
      본문HTML: row.content_html ?? undefined,
      발행상태: row.status ?? undefined,
    },
  };
}

/**
 * 검색 대상 필드.
 * 사업명·지원대상만 보면 "서울", "창업" 같은 자연스러운 검색어가 걸리지 않는다.
 * 지역·카테고리·신청방법까지 넓혀 체감 적중률을 올린다.
 */
// summary: 카드에 보이는 한 줄 요약 — 흔히 부르는 이름이 여기 있다 ("구직급여(실업급여)")
const SEARCH_FIELDS = ["name", "summary", "target", "category", "region", "district", "apply_method"];

/** 검색어를 낱말로 분해. 너무 많으면 쿼리가 길어지므로 4개까지만 쓴다. */
function searchTerms(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/\s+/)
    .map((t) => sanitizeSearchTerm(t))
    .filter((t) => t.length > 0)
    .slice(0, 4);
}

const PROGRAM_LIST_COLUMNS =
  "id,name,category,target,amount,summary,apply_method,deadline,application_end,url,slug,region,district,status";

/**
 * 목록 정렬 키 — 화면(정렬 선택)·API·DB 가 같은 세 가지만 본다.
 *   deadline : 마감임박순(기본) — D-day 가 가까운 순, 같은 날이면 최신순, 상시·기간미상은 맨 뒤
 *   latest   : 최신순
 *   views    : 인기순(원문 조회수 programs.views) — 없는 출처는 뒤, 같으면 최신순
 * 옛 주소의 `sort=name` 은 받아만 주고(이름순) 화면 선택지에는 두지 않는다.
 */
export type ProgramSort = "deadline" | "latest" | "views" | "name";

export function normalizeSort(sort?: string | null): ProgramSort {
  if (sort === "latest" || sort === "views" || sort === "name") return sort;
  return "deadline";
}

/**
 * programs.views 컬럼이 없는 DB(마이그레이션 013 이전)를 한 번만 확인한다.
 * 인기순으로 정렬하다 컬럼이 없다는 오류가 나면 이 값을 켜고 마감임박순으로 다시 조회한다 —
 * 목록이 500 이 되지 않게 하는 방어다(views 는 정렬에만 쓰고 SELECT 하지 않는다).
 */
let _viewsColumnMissing = false;

/**
 * 목록에 내보낼 행인가 — 1) 마감이 지난 글 2) 대표 글에 합친 중복 글(lib/duplicates.ts)은 false.
 * 화면에 나가는 목록·추천·사이트맵·llms.txt 는 모두 이 판정을 지난다 — 한 곳만 빠뜨리면
 * 숨긴 글이 그 화면에만 새어 나온다.
 */
export function isPresentable(r: { application_end?: string | null; deadline?: string | null; slug?: string | null }): boolean {
  return !isPastEnd(r.application_end, r.deadline) && !isMergedDuplicateSlug(r.slug);
}

/** 같은 id 가 한 장에 두 번 나오지 않게 — 페이징 경계에서 생긴 중복의 이중 방어 (2026-12-10 점검) */
function uniqueById<T extends { id: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)));
}

// ── programs 조회 ───────────────────────────────────────────

export interface ListProgramsParams {
  includeCommon?: boolean;
  cat?: string | null;
  q?: string | null;
  region?: string | null;
  sigungu?: string | null;
  sort?: string | null;
  pageSize?: number;
  /** 시작 행 인덱스(문자열). 응답의 offset을 그대로 되돌려주면 됩니다. */
  offset?: string | null;
}

/** Airtable 응답과 동일한 { records, offset } 형태를 유지합니다. */
export async function listPrograms(
  params: ListProgramsParams
): Promise<{ records: ProgramRecord[]; offset?: string }> {
  const pageSize = Math.min(params.pageSize ?? 30, 100);
  const from = Math.max(parseInt(params.offset || "0", 10) || 0, 0);

  // 공통 조건 — 분야·검색어. (검색: 공백으로 나눈 낱말을 모두 만족(AND), 낱말 하나는 아래 필드 중 어디에 있어도 됨(OR).
  //   "서울 청년" → (서울이 어딘가에) AND (청년이 어딘가에). supabase-js 의 .or() 를 여러 번 부르면 서로 AND 로 묶인다.)
  // 인기순은 views 컬럼이 없는 DB(013 이전)에서는 마감임박순으로 물러난다 (한 번 확인하면 기억한다)
  const requestedSort = normalizeSort(params.sort);
  const sort: ProgramSort = requestedSort === "views" && _viewsColumnMissing ? "deadline" : requestedSort;
  const today = kstToday();
  // 공통 조건에는 **아직 신청 가능한 글** 조건이 늘 붙는다 (status='expired' + 종료일 이중 방어).
  // 종료일이 비어 있는 상시·기간미상은 남기고, 종료일이 오늘보다 앞선 글만 DB 에서 뺀다.
  const base = () => {
    let q = publicDb()
      .from("programs")
      .select(PROGRAM_LIST_COLUMNS)
      .in("status", VISIBLE_STATUS)
      .or(openEndFilter(today));
    if (params.cat) q = q.eq("category", params.cat);
    for (const term of searchTerms(params.q)) {
      q = q.or(SEARCH_FIELDS.map((f) => `${f}.ilike.%${term}%`).join(","));
    }
    return q;
  };
  // 정렬 — 기본은 마감임박순. 마감 없는(상시) 건은 뒤로 보낸다.
  // 맨 끝 `id` 는 **동점 타이브레이커**다. 마감일·작성시각이 같은 글(수집 배치가 같은 초에 넣은 글)이 많아
  // 두 키만으로 정렬하면 동점 행의 순서가 조회마다 달라진다 — 서버가 그린 앞 장과 '더 보기'의 창이
  // 어긋나 같은 카드가 두 번 나오고 다른 카드가 빠졌다(2026-12-07, /category/welfare 4건).
  // id 는 기본키라 순서가 흔들리지 않는다.
  const ordered = <Q extends { order: (c: string, o: { ascending: boolean; nullsFirst?: boolean }) => Q }>(q: Q, key: ProgramSort): Q => {
    const tied = (x: Q): Q => x.order("id", { ascending: true });
    if (key === "name") return tied(q.order("name", { ascending: true }));
    if (key === "latest") return tied(q.order("created_at", { ascending: false }));
    if (key === "views") return tied(q.order("views", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }));
    return tied(q.order("application_end", { ascending: true, nullsFirst: false }).order("created_at", { ascending: false }));
  };

  // 한 번의 조회 — 정렬 키를 바꿔 다시 부를 수 있게 함수로 둔다(views 컬럼 없는 DB 대비)
  const fetchRows = async (key: ProgramSort): Promise<ProgramRow[]> => {
    const scopeDistrict = params.includeCommon && params.region ? (params.sigungu || "") : "";
    if (params.includeCommon && params.region) {
      // 지역을 고른 목적은 "우리 동네 것부터" — 지역 전용을 먼저, 전국 공통을 그 뒤에 묶어서 한 목록으로 페이지를 넘긴다.
      // (한 쿼리의 .or() 로는 그룹 순서를 보장할 수 없어 두 번 조회해 이어 붙인다)
      const safeDistrict = /^[가-힣a-zA-Z0-9\s]{1,40}$/.test(scopeDistrict) ? scopeDistrict : "";
      const localOf = <Q extends { in: (c: string, v: string[]) => Q; or: (f: string) => Q }>(q: Q): Q => {
        q = q.in("region", sidoAliases(params.region!));
        return safeDistrict ? q.or(`district.eq.${safeDistrict},district.is.null,district.eq.,district.eq.전체`) : q;
      };
      // 지역 전용 건수 — 전국 공통 쿼리의 시작 위치(offset)를 맞추는 데 쓴다 (같은 분야·검색·신청 가능 조건)
      let countQ = publicDb().from("programs").select("id", { count: "exact", head: true }).in("status", VISIBLE_STATUS).or(openEndFilter(today));
      if (params.cat) countQ = countQ.eq("category", params.cat);
      for (const term of searchTerms(params.q)) countQ = countQ.or(SEARCH_FIELDS.map((f) => `${f}.ilike.%${term}%`).join(","));
      const { count, error: countError } = await localOf(countQ);
      if (countError) throw new Error(`programs 건수 조회 실패: ${countError.message}`);
      const localTotal = count ?? 0;

      const want = pageSize + 1; // 다음 페이지 존재 여부용 1건 더
      const local: ProgramRow[] = from < localTotal
        ? (((await ordered(localOf(base()), key).range(from, from + want - 1)).data ?? []) as unknown as ProgramRow[])
        : [];
      const remaining = want - local.length;
      let common: ProgramRow[] = [];
      if (remaining > 0) {
        const cFrom = Math.max(0, from - localTotal);
        const { data, error } = await ordered(base().eq("region", "전국"), key).range(cFrom, cFrom + remaining - 1);
        if (error) throw new Error(`programs 조회 실패: ${error.message}`);
        common = (data ?? []) as unknown as ProgramRow[];
      }
      return [...local, ...common];
    }
    let query = base();
    if (params.region) query = query.in("region", sidoAliases(params.region));
    if (params.sigungu) query = query.eq("district", params.sigungu);
    const { data, error } = await ordered(query, key).range(from, from + pageSize);
    if (error) throw new Error(`programs 조회 실패: ${error.message}`);
    return (data ?? []) as unknown as ProgramRow[];
  };

  let rows: ProgramRow[];
  try {
    rows = await fetchRows(sort);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // 013 이전 DB — views 컬럼이 없어 인기순 정렬만 실패한다. 마감임박순으로 다시 읽고 기억한다.
    if (sort === "views" && /views/i.test(message)) {
      _viewsColumnMissing = true;
      rows = await fetchRows("deadline");
    } else {
      throw err;
    }
  }

  // 이중 방어 — 응답 단에서 한 번 더: status 만으로는 못 거른 지난 공고(수집·마감 정리가 하루 늦은 경우)를 뺀다.
  // 종료일을 못 읽는 상시·기간미상은 남긴다.
  //
  // 창은 **먼저 자르고 거른다**: 이 장에 속한 행은 from .. from+pageSize-1 이고, 다음 장 여부를
  // 보려고 1건 더 받아 온 그 행(from+pageSize)은 다음 장의 첫 행이다. 거르기부터 하면 이 장 안에서
  // 한 건이 걸러진 만큼 1건 더 받아 온 행이 이 장에 섮이고, 다음 장에 그 행이 또 나와 같은 카드가
  // 두 번 보인다(2026-12-07: /category/welfare 영월군 글 1건).
  // hasNext 는 **거르기 전** 받아 온 행 수로 정한다 — 거른 뒤에 세면 지난 공고가 한 건 섮인 것만으로
  // '다음 없음'이 되어 목록이 조기 종료된다(같은 날 /category/welfare 가 90건에서 끝났다).
  // offset 은 DB 행 위치라 창 크기(pageSize)만큼 움직인다.
  const rawCount = rows.length;
  const hasNext = rawCount > pageSize;
  // 같은 id 가 한 장에 두 번(페이징 경계·두 조회를 이어 붙인 경우) 나오지 않게 한 번 더 거른다 (2026-12-10 점검)
  const page = uniqueById(rows.slice(0, pageSize).filter(isPresentable));

  return {
    records: await withReviewCounts(page.map(toProgramRecord)),
    ...(hasNext ? { offset: String(from + pageSize) } : {}),
  };
}

export async function findProgramBySlug(
  slug: string,
  statuses: string[] = VISIBLE_STATUS
): Promise<ProgramRow | null> {
  const { data, error } = await publicDb()
    .from("programs")
    .select("*")
    .eq("slug", slug)
    .in("status", statuses)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`programs 조회 실패: ${error.message}`);
  return (data as ProgramRow | null) ?? null;
}

/**
 * 상세 페이지용 — 마감으로 내려간 글(status='expired')도 함께 읽는다.
 * 내려간 글은 목록·검색에서 빠지지만 주소는 남아, 이 함수로 읽어 "마감된 지원사업" 안내를 보여 준다.
 * 행 자체가 지워진 뒤(유예 30일 경과)는 null → 404.
 */
export async function findProgramForDetail(slug: string): Promise<ProgramRow | null> {
  return findProgramBySlug(slug, DETAIL_STATUS);
}

/**
 * 상세 하단 추천의 기준값만 — 분야·지역·시군구·제목·요약.
 *
 * `/api/post/related?slug=…` 처럼 **slug 만 온 호출**(AI 에이전트가 llms.txt 예시를 그대로 부르는 모양)에서
 * 글 자신의 값을 기준으로 추천을 고르려고 읽는다. 본문(content_html)·첨부(guide)는 읽지 않는다 — 행 하나를
 * 가볍게 한 번 더 읽는 것뿐이라 CPU·전송량 부담이 작다(2026-12-14).
 */
export async function findProgramSignals(slug: string): Promise<{
  category: string | null;
  region: string | null;
  district: string | null;
  name: string | null;
  summary: string | null;
  target: string | null;
} | null> {
  const { data, error } = await publicDb()
    .from("programs")
    .select("category,region,district,name,summary,target")
    .eq("slug", slug)
    .in("status", DETAIL_STATUS)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`programs 기준값 조회 실패: ${error.message}`);
  return (data as { category: string | null; region: string | null; district: string | null; name: string | null; summary: string | null; target: string | null } | null) ?? null;
}

/**
 * 서식 다운로드 안내 페이지(`/post/[slug]/download`)가 그리는 칸만.
 *
 * 2026-12-12: 이 화면은 원문 본문(`content_html`)을 그리지 않는다. 그런데도 상세용 조회(`select *`)를
 * 그대로 써서 **배포마다 400쪽 × 전 칸(행당 6.8KB)** 을 읽고 있었다 — Supabase 전송량에서 배포분의
 * 큰 몫이 여기서 나왔다. 아래 칸만 읽으면 content_html(행의 절반 안팎)과 상세 인터랙티브 블록
 * (pitfalls·year_changes·self_check_items·checklist_docs)을 빼고 읽는다. 그래서 `guide`(서식 목록이
 * 들어 있다)는 그대로 남긴다 — 서식 파일 주소는 `programs.guide.forms[i]` 에만 있다(lib/form-download.ts).
 */
const DOWNLOAD_COLUMNS = [
  "id", "name", "category", "summary", "target", "amount", "apply_method", "deadline", "application_end",
  "url", "slug", "region", "district", "status", "source", "provider_name", "managing_agency",
  "contact", "collected_at", "source_updated_at", "created_at", "guide",
].join(",");

export async function findProgramForDownload(slug: string): Promise<ProgramRow | null> {
  const { data, error } = await publicDb()
    .from("programs")
    .select(DOWNLOAD_COLUMNS)
    .eq("slug", slug)
    .in("status", DETAIL_STATUS)
    .limit(1)
    .maybeSingle();
  if (error) {
    // 이 칸 이름이 이 DB 판과 어긋나면(옛 DB·칸 이름 변경) 서식 화면이 전부 404 가 되어 버린다 —
    // 그때는 예전과 같이 상세용 전 칸 조회로 물러선다(배포 뒤 로그로 알 수 있게 남긴다).
    console.warn("[programs] 서식 안내용 조회 실패 — 상세용 전 칸 조회로 물러섭니다:", error.message);
    return findProgramForDetail(slug);
  }
  return (data as unknown as ProgramRow | null) ?? null;
}

// ── 지역 허브·새 소식 허브 (5분 캐시 publicDb) ───────────────────

const HUB_COLUMNS = `${PROGRAM_LIST_COLUMNS},application_end,application_start,registered_at,created_at`;
type HubRow = ProgramRow & { application_end?: string | null; created_at?: string | null };

/** 마감이 가까운 순 — 날짜가 있는 사업 먼저, 상시·날짜 없음은 뒤로 */
function byDeadline(rows: HubRow[]): HubRow[] {
  const end = (r: HubRow) => deadlineEnd(r.application_end, r.deadline) ?? "9999-12-31";
  return [...rows].sort((a, b) => end(a).localeCompare(end(b)));
}


/** 같은 지역 목록의 관련도 하한 — 시도만 같은 글(0점)은 보여 주지 않는다 (2026-12-15) */
const SAME_REGION_MIN_SCORE = 2;

/**
 * 같은 지역의 다른 지원 — 시군구가 있으면 그 시군구(및 시도 전체), 없으면 시도. 마감 가까운 순, 마감 지난 것 제외.
 * 전국 사업은 호출하지 않는다 (의미 없음).
 *
 * 2026-12-15 점검: 마감 가까운 순 80건에서 그냥 앞 4장을 집어, 동작구 보일러(주거) 상세의 "같은 지역" 칸에
 * 국민대 창업 부트캠프·난임 시술비처럼 **지역만 같은 무관한 글**이 나갔다. 이제 같은 시군구(+2)·같은 분야(+2)·
 * 겹치는 핵심 낱말(각 +1, 최대 2)로 줄을 세우고, 2점 미만(시도만 같은 글)은 채우지 않는다.
 */
export async function listSameRegionPrograms(
  region: string,
  district: string | null | undefined,
  excludeSlug: string,
  limit = 4,
  seed: { category?: string | null; keywords?: string[] } = {}
): Promise<ProgramRecord[]> {
  const sido = normalizeSido(region);
  if (!sido || sido === "전국") return [];
  // 마감 가까운 순으로 80건만 읽고 그 안에서 고른다 — 예전에는 정렬 없이 500건을 받아
  // 상세 페이지를 그릴 때마다 500행을 JSON 으로 풀고 정렬했다(Workers CPU 10ms 에 부담).
  // 한 시도에 공개 글이 80건을 넘는 경우는 드물고, 넘어도 마감 가까운 80건에서 고르는 편이 낫다.
  const { data, error } = await publicDb()
    .from("programs")
    .select(HUB_COLUMNS)
    .in("region", sidoAliases(sido))
    .neq("slug", excludeSlug)
    .in("status", VISIBLE_STATUS)
    .or(openEndFilter())
    .order("application_end", { ascending: true, nullsFirst: false })
    .limit(80);
  if (error) return [];
  const rows = (data ?? []) as unknown as HubRow[];
  const open = byDeadline(rows).filter(isPresentable);
  const d = (district ?? "").trim();
  const local = d && d !== "전체" ? open.filter((r) => districtMatches(r.district, d) || isSidoWide(r.district)) : open;
  // 같은 시군구(+2) · 같은 분야(+2) · 겹치는 핵심 낱말(각 +1, 최대 2)
  const words = new Set((seed.keywords ?? []).filter(Boolean));
  const score = (r: HubRow): number => {
    let s = 0;
    if (d && d !== "전체" && districtMatches(r.district, d)) s += 2;
    if (seed.category && r.category && seed.category === r.category) s += 2;
    if (words.size) {
      const mine = new Set(keywordsOf(r.name, r.summary, r.target));
      let hit = 0;
      for (const word of words) if (mine.has(word) && ++hit >= 2) break;
      s += hit;
    }
    return s;
  };
  const picked = local
    .map((row) => ({ row, s: score(row) }))
    .filter((x) => x.s >= SAME_REGION_MIN_SCORE)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.row);
  return withReviewCounts(picked.map(toProgramRecord));
}

/**
 * 지금 접수 중인 사업 중 분야와 상관없이 마감 임박 순 — 계산기 카드가 모자랄 때 빈자리를 채운다.
 * listOpenProgramsByCategories 와 같은 모양(guide 포함)으로 돌려준다.
 */
export async function listOpenPrograms(limit = 4, excludeSlugs: string[] = []): Promise<ProgramRow[]> {
  const { data, error } = await publicDb()
    .from("programs")
    .select(`${PROGRAM_LIST_COLUMNS},application_end,guide`)
    .in("status", VISIBLE_STATUS)
    .or(openEndFilter())
    .order("application_end", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(limit * 4 + excludeSlugs.length);
  if (error) return [];
  const rows = (data ?? []) as unknown as (ProgramRow & { application_end?: string | null })[];
  const skip = new Set(excludeSlugs);
  return rows
    .filter((r) => !!r.slug && !skip.has(r.slug))
    .filter(isPresentable)
    .slice(0, limit);
}

/**
 * 상세 하단 폴백 — 같은 분야·같은 지역 사업이 모자랄 때 마감 임박 순으로 채운다.
 * (분야가 적은 초기에는 '이런 지원사업도 있어요' 가 아예 비어 한 페이지만 보고 나가게 된다)
 */
export async function listFallbackPrograms(excludeSlugs: string[], limit = 4): Promise<ProgramRecord[]> {
  const { data, error } = await publicDb()
    .from("programs")
    .select(HUB_COLUMNS)
    .in("status", VISIBLE_STATUS)
    .or(openEndFilter())
    .order("application_end", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(limit + excludeSlugs.length);
  if (error) throw new Error(`programs 폴백 조회 실패: ${error.message}`);
  const skip = new Set(excludeSlugs);
  return withReviewCounts(
    ((data ?? []) as ProgramRow[])
      .filter((r) => r.slug && !skip.has(r.slug) && isPresentable(r))
      .slice(0, limit)
      .map(toProgramRecord)
  );
}

/**
 * 지금 접수 중인 사업 중 분야가 맞는 것 — 계산기 결과 아래 "확인해 볼 만한 지원사업" 에 쓴다.
 * 마감이 지난 것·마감 문구가 지난 것은 빼고, 마감 임박 순(상시는 뒤)으로 돌려준다.
 * guide(준비서류)를 함께 읽어 카드마다 서류 요약을 붙인다 — 3건만 읽으므로 부담이 작다.
 */
export async function listOpenProgramsByCategories(
  categories: string[],
  limit = 3
): Promise<ProgramRow[]> {
  const cats = categories.filter(Boolean);
  if (!cats.length) return [];
  const { data, error } = await publicDb()
    .from("programs")
    .select(`${PROGRAM_LIST_COLUMNS},application_end,guide`)
    .in("category", cats)
    .in("status", VISIBLE_STATUS)
    .or(openEndFilter())
    .order("application_end", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(limit * 4);
  if (error) return [];
  const rows = (data ?? []) as unknown as (ProgramRow & { application_end?: string | null })[];
  return rows
    .filter((r) => !!r.slug)
    .filter(isPresentable)
    .slice(0, limit);
}

/**
 * 계산기 결과의 '관련 제도' — 이름·요약에 낱말이 들어간 **지금 접수 중인** 사업만.
 * 계산기마다 맞는 분야(육아·주거…)가 따로 없거나, 분야 안에서도 국민취업지원제도·조기재취업수당처럼
 * 실업급여와 직접 이어지는 제도를 먼저 보여 주기 위해 쓴다 (lib/calc-next-steps.ts).
 */
export async function listOpenProgramsByKeywords(keywords: string[], limit = 3): Promise<ProgramRow[]> {
  const terms = keywords
    .map((k) => k.replace(/[(),%"\\]/g, "").trim())
    .filter((k) => k.length >= 2)
    .slice(0, 6);
  if (!terms.length) return [];
  const or = terms.map((k) => `name.ilike.%${k}%,summary.ilike.%${k}%`).join(",");
  const { data, error } = await publicDb()
    .from("programs")
    .select(`${PROGRAM_LIST_COLUMNS},application_end,guide`)
    .in("status", VISIBLE_STATUS)
    // 마감 조건은 여기서 .or 로 한 번 더 걸지 않는다 — postgrest 에서 or 가 두 번이면 뒤엣것만 남는다.
    // 아래에서 isPastEnd 로 한 번 더 거른다(수집·마감 정리가 하루 늦어도 지난 공고가 새지 않게).
    .or(or)
    .order("application_end", { ascending: true, nullsFirst: false })
    .limit(limit * 8);
  if (error) return [];
  const rows = (data ?? []) as unknown as (ProgramRow & { application_end?: string | null })[];
  return rows
    .filter((r) => !!r.slug)
    .filter(isPresentable)
    .slice(0, limit);
}

/**
 * 상세 페이지 하단의 "같은 지역"·"이런 지원사업도" 칸 재료를 한 번에.
 *
 * 2026-11-25 이전에는 상세 페이지 서버 렌더가 이 세 조회(같은 지역 80행 + 같은 분야 + 폴백)를
 * 매번 하고 카드 4~8장을 서버 HTML 에 그렸다. 그 무게가 Workers 무료 플랜 CPU 10ms 를 넘겨
 * 일부 글(142건 중 21건)의 ISR 재생성이 계속 실패하고 캐시가 STALE 에 고정됐다.
 * 지금은 이 함수를 **API 라우트(/api/post/related)** 에서만 부르고, 페이지는 브라우저에서 받아 그린다.
 * (본문·제목·한눈에 보기·FAQ·자격 확인 같은 SEO 본문은 그대로 서버 HTML 에 남는다)
 */
export async function listDetailRelated(args: {
  slug: string;
  category?: string | null;
  region?: string | null;
  district?: string | null;
  /** 지금 글의 제목·요약 — 추천 점수의 "핵심 키워드"로 쓴다 (브라우저가 넘긴다) */
  keywords?: string[];
  limit?: number;
}): Promise<{ same: ProgramRecord[]; related: ProgramRecord[] }> {
  const limit = args.limit ?? 4;
  // "같은 지역에서 받을 수 있는 다른 지원"은 마감임박 순 목록 그대로,
  // "이런 지원사업도 있어요"는 네 사이트 공통 점수식(lib/recommend.ts)으로 고른다.
  // 2026-12-07: 두 목록에 같은 글이 겹쳐 같은 카드가 위아래로 두 번 나왔다(점검에서 확인).
  // 추천 쪽은 후보를 넉넉히 받아 두고, 같은 지역 목록에 이미 있는 글은 빼고 채운다.
  const [same, recommended] = await Promise.all([
    args.region
      ? listSameRegionPrograms(args.region, args.district, args.slug, limit, {
          category: args.category,
          keywords: args.keywords ?? [],
        })
      : Promise.resolve([]),
    recommendPrograms(
      {
        category: args.category,
        region: args.region,
        district: args.district,
        keywords: args.keywords ?? [],
        excludeSlugs: [args.slug],
      },
      limit * 2
    ),
  ]);
  const alreadyShown = new Set(same.map((r) => r.id));
  const related = recommended.filter((r) => !alreadyShown.has(r.id)).slice(0, limit);
  return { same, related };
}

// ── 비슷한 공고 추천 (네 사이트 공통 점수식) ─────────────────────

/** 추천 후보 조회용 즐 — 조회수(인기)와 마감일·키워드가 들어간다 */
const RECOMMEND_COLUMNS =
  "id,name,category,target,amount,summary,apply_method,deadline,application_end,url,slug,region,district,status,views,created_at";

interface RecommendRow extends Omit<ProgramRow, "created_at"> {
  application_end?: string | null;
  views?: number | null;
  created_at?: string | null;
}

/** DB 행 → 점수식 입력 (lib/recommend.ts 의 RecommendCandidate) */
function toRecommendCandidate(row: RecommendRow) {
  return {
    row,
    slug: row.slug,
    category: row.category,
    region: row.region,
    district: row.district,
    applicationEnd: row.application_end ?? null,
    deadlineText: row.deadline,
    views: row.views ?? 0,
    createdAt: row.created_at ?? null,
    name: row.name,
    summary: row.summary ?? null,
    // 지원 대상도 '핵심 낱말'로 비교한다 — 같은 취약계층·청년 대상 공고를 찾는 데 쓴다 (2026-12-15)
    target: row.target ?? null,
  };
}

/**
 * 추천 후보 — **관계 있는 글만** 읽는다: 같은 분야(전국 공고 포함) 와 같은 지역 두 갈래.
 *
 * 2026-12-15 점검: 예전에는 최근 300건을 통째로 읽었다. 그래서 후보에 관계없는 글이 섞이고,
 * 점수가 다 0 이면 인기순으로 4장을 채우는 바람에 동작구 보일러 상세에 전북 한부모 월동비·
 * 청양군 관외 대학생이 나갔다(12-14 #165 수정 이후에도 재현). 분야·지역으로 후보를 먼저 좁히면
 * 점수식(lib/recommend.ts)의 하한이 빈 칸을 무관한 글로 채우지 않는다.
 * 두 조회 모두 같은 보이는 조건(status·마감)을 쓰고, 중복은 id 로 합친다.
 */
async function recommendCandidates(seed: RecommendSeed): Promise<RecommendRow[]> {
  const base = () =>
    publicDb()
      .from("programs")
      .select(RECOMMEND_COLUMNS)
      .in("status", VISIBLE_STATUS)
      .or(openEndFilter());
  const loads: PromiseLike<unknown[]>[] = [];
  if (seed.category) {
    loads.push(
      base()
        .eq("category", seed.category)
        .order("created_at", { ascending: false })
        .limit(120)
        .then((res) => (res.data ?? []) as unknown[])
    );
  }
  const sido = (seed.region ?? "").trim();
  if (sido && sido !== "전국") {
    loads.push(
      base()
        .in("region", sidoAliases(sido))
        .order("created_at", { ascending: false })
        .limit(120)
        .then((res) => (res.data ?? []) as unknown[])
    );
  }
  const merged = new Map<string, RecommendRow>();
  for (const list of await Promise.all(loads)) {
    for (const row of list as RecommendRow[]) {
      if (row.id && !merged.has(row.id)) merged.set(row.id, row);
    }
  }
  return Array.from(merged.values()).filter(isPresentable);
}

/**
 * 비슷한 공고 추천 — 지금 신청 가능한 글만 후보로 두고 점수식으로 고른다.
 * 상세 하단(API)과 마감된 글 상단 안내가 같이 쓴다.
 *
 * 분야·시군구·핵심 낱말이 하나도 안 맞는 글은 채우지 않는다 — 카드가 2장이라도 무관한 4장보다 낫다.
 */
export async function recommendPrograms(seed: RecommendSeed, limit = 3): Promise<ProgramRecord[]> {
  const candidates = await recommendCandidates(seed);
  const rows = candidates.map(toRecommendCandidate);
  const picked = rankRecommendations(rows, seed, Math.max(limit, RECOMMEND_MIN), new Date(), true);
  return withReviewCounts(picked.map((p) => toProgramRecord(p.row as unknown as ProgramRow)));
}

export async function listRelatedPrograms(
  category: string,
  excludeSlug: string,
  limit = 4
): Promise<ProgramRecord[]> {
  const { data, error } = await publicDb()
    .from("programs")
    .select(PROGRAM_LIST_COLUMNS)
    .eq("category", category)
    .neq("slug", excludeSlug)
    .in("status", VISIBLE_STATUS)
    .or(openEndFilter())
    .order("application_end", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return [];
  return withReviewCounts(
    ((data ?? []) as unknown as ProgramRow[])
      .filter(isPresentable)
      .map(toProgramRecord)
  );
}

export async function listProgramsByRegion(
  sido: string,
  category: string | null,
  limit = 50
): Promise<ProgramRecord[]> {
  let query = publicDb()
    .from("programs")
    .select(PROGRAM_LIST_COLUMNS)
    .in("region", sidoAliases(sido))
    .in("status", VISIBLE_STATUS)
    .or(openEndFilter());
  if (category) query = query.eq("category", category);

  const { data, error } = await query
    .order("application_end", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`지역별 programs 조회 실패: ${error.message}`);
  return withReviewCounts(
    ((data ?? []) as unknown as ProgramRow[])
      .filter(isPresentable)
      .map(toProgramRecord)
  );
}

/** 분야 페이지 목록 — 마감 임박·최신 순 (지난 공고는 뺀다) */
export async function listProgramsByCategory(category: string, limit = 100): Promise<ProgramRecord[]> {
  const { data, error } = await publicDb()
    .from("programs")
    .select(PROGRAM_LIST_COLUMNS)
    .eq("category", category)
    .in("status", VISIBLE_STATUS)
    .or(openEndFilter())
    .order("application_end", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`분야별 programs 조회 실패: ${error.message}`);
  return withReviewCounts(
    ((data ?? []) as unknown as ProgramRow[])
      .filter(isPresentable)
      .map(toProgramRecord)
  );
}

/**
 * 분야별 공개 건수 — 목록을 받지 않고 세기만 한다(사이트맵의 얇은 분야 판정용).
 * `listProgramsByCategory(...).length` 와 같은 조건·같은 상태 필터를 쓴다.
 */
export async function countVisibleProgramsByCategory(category: string): Promise<number> {
  const { count, error } = await publicDb()
    .from("programs")
    .select("id", { count: "exact", head: true })
    .eq("category", category)
    .in("status", VISIBLE_STATUS)
    // 상태(expired)와 날짜를 둘 다 본다 — 마감 정리가 하루 늦어도 지난 공고가 건수에 남지 않게
    .or(openEndFilter());
  if (error) throw new Error(`분야별 programs 건수 조회 실패: ${error.message}`);
  return count ?? 0;
}

// ── bookmarks (찜) — 개인 데이터라 캐시 없는 db() 만 쓴다 ─────────

export async function listBookmarkIds(memberId: string): Promise<string[]> {
  const { data, error } = await db().from("bookmarks").select("program_id").eq("member_id", memberId);
  if (error) throw new Error(`bookmarks 조회 실패: ${error.message}`);
  return (data ?? []).map((r: { program_id: string }) => r.program_id);
}

/** 찜 추가 — 없는 사업 id 는 FK 로 걸러지므로, 먼저 공개된 사업만 남긴다 */
export async function addBookmarks(memberId: string, programIds: string[]): Promise<void> {
  const ids = Array.from(new Set(programIds)).slice(0, 200);
  if (ids.length === 0) return;
  const { data: valid } = await db().from("programs").select("id").in("id", ids).in("status", VISIBLE_STATUS);
  const rows = (valid ?? []).map((r: { id: string }) => ({ member_id: memberId, program_id: r.id }));
  if (rows.length === 0) return;
  const { error } = await db().from("bookmarks").upsert(rows, { onConflict: "member_id,program_id", ignoreDuplicates: true });
  if (error) throw new Error(`bookmarks 저장 실패: ${error.message}`);
}

export async function removeBookmark(memberId: string, programId: string): Promise<void> {
  const { error } = await db().from("bookmarks").delete().eq("member_id", memberId).eq("program_id", programId);
  if (error) throw new Error(`bookmarks 삭제 실패: ${error.message}`);
}

export interface BookmarkedProgram extends ProgramRecord {
  /** 마감 날짜 계산용 */
  applicationEnd: string | null;
  bookmarkedAt: string;
}

export async function listBookmarkedPrograms(memberId: string): Promise<BookmarkedProgram[]> {
  const { data, error } = await db()
    .from("bookmarks")
    .select(`created_at, programs(${PROGRAM_LIST_COLUMNS},application_end)`)
    .eq("member_id", memberId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`찜 목록 조회 실패: ${error.message}`);
  type Row = { created_at: string; programs: (ProgramRow & { application_end: string | null }) | null };
  const records = ((data ?? []) as unknown as Row[])
    .filter((r) => r.programs)
    .map((r) => ({
      ...toProgramRecord(r.programs!),
      applicationEnd: r.programs!.application_end,
      bookmarkedAt: r.created_at,
    }));
  return withReviewCounts(records);
}

/** 비회원 찜 — 브라우저에 저장된 id 로 카드 정보를 가져온다 (공개 컬럼만, 공개 상태만) */
export async function listProgramsByIds(ids: string[]): Promise<BookmarkedProgram[]> {
  const clean = Array.from(new Set(ids.filter((v) => /^[0-9a-f-]{8,64}$/i.test(v)))).slice(0, 50);
  if (clean.length === 0) return [];
  const { data, error } = await publicDb()
    .from("programs")
    .select(`${PROGRAM_LIST_COLUMNS},application_end`)
    .in("id", clean)
    .in("status", VISIBLE_STATUS);
  if (error) throw new Error(`programs id 조회 실패: ${error.message}`);
  const rows = (data ?? []) as unknown as (ProgramRow & { application_end: string | null })[];
  // 저장한 순서(최근 찜이 앞)를 지킨다
  const order = new Map(clean.map((id, i) => [id, i]));
  return withReviewCounts(
    rows
      .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
      .map((r) => ({ ...toProgramRecord(r), applicationEnd: r.application_end, bookmarkedAt: "" }))
  );
}

/**
 * 시도 공개 건수 — 행을 받지 않고 세기만 한다(head count).
 * 2026-12-17: 지역 허브의 metadata 가 500행을 받아 `length` 만 보느라 배포마다
 * 17쪽 × 500행을 헛되게 읽었다(전송량). 목록 함수와 같은 조건을 쓴다.
 */
export async function countVisibleProgramsByRegion(sido: string): Promise<number> {
  const { count, error } = await publicDb()
    .from("programs")
    .select("id", { count: "exact", head: true })
    .in("region", sidoAliases(sido))
    .in("status", VISIBLE_STATUS)
    .or(openEndFilter());
  if (error) throw new Error(`지역별 programs 건수 조회 실패: ${error.message}`);
  return count ?? 0;
}

/** 지역 페이지의 카테고리별 건수 */
export async function countProgramsByCategoryInRegion(
  sido: string
): Promise<Record<string, number>> {
  const { data, error } = await publicDb()
    .from("programs")
    .select("category,slug,deadline,application_end")
    .in("region", sidoAliases(sido))
    .in("status", VISIBLE_STATUS)
    // 상태(expired)와 날짜를 둘 다 본다 — 지역 탭의 분야 건수가 마감된 글·중복 글을 세지 않게
    .or(openEndFilter())
    .limit(1000);
  if (error) return {};
  return ((data ?? []) as { category: string | null; slug: string | null; deadline: string | null; application_end: string | null }[])
    .filter(isPresentable)
    .reduce<Record<string, number>>(
    (acc, r) => {
      if (r.category) acc[r.category] = (acc[r.category] || 0) + 1;
      return acc;
    },
    {}
  );
}

// ── 지역×상황 총정리 (/summary) ─────────────────────────────

/**
 * 지역×분야 건수 격자 — { 서울: { 출산: 12, 육아: 9 }, 전국: { 청년: 31 } }.
 *
 * 2026-12-17: 지역×상황 총정리(/summary)를 만들면서, 조합마다 따로 세면 시도 17 × 분야 6 = 102번을
 * DB 에 물어야 했다. 공고 데이터는 하루 한 번만 바뀌므로 **한 번 읽어 한 격자로 세고** 몇 분 기억한다
 * (배포 때 100여 쪽이 이 격자를 함께 쓴다 — Supabase 전송량·Workers CPU 를 둘 다 아낀다).
 * 마감된 글·합친 중복 글은 세지 않는다(목록·사이트맵과 같은 기준, isPresentable).
 */
const REGION_CATEGORY_TTL_MS = 10 * 60 * 1000;
const _regionCategoryCache = ttlCache<Record<string, Record<string, number>>>(REGION_CATEGORY_TTL_MS);

export async function countProgramsByRegionCategory(): Promise<Record<string, Record<string, number>>> {
  const cached = _regionCategoryCache.get();
  if (cached) return cached;
  // 2026-12-27: `.limit(5000)` 한 번 조회는 PostgREST max-rows(기본 1,000)에서 조용히 잘려 지역×분야 건수가
  // 과소했다. 1,000행씩 id 순으로 끝까지 읽는다(경계에서 겹치거나 빠지지 않게 id 로 순서 고정).
  type Row = { region: string | null; category: string | null; slug: string | null; deadline: string | null; application_end: string | null };
  const rows = await readAllPages<Row>(
    (from, to) =>
      publicDb()
        .from("programs")
        .select("region,category,slug,deadline,application_end")
        .in("status", VISIBLE_STATUS)
        // 상태(expired)와 종료일을 둘 다 본다 — 마감 정리가 하루 늦어도 지난 공고가 건수에 남지 않게
        .or(openEndFilter())
        .order("id", { ascending: true })
        .range(from, to),
    "지역×분야 programs"
  ).catch(() => null);
  if (rows === null) return _regionCategoryCache.peek() ?? {};
  const out: Record<string, Record<string, number>> = {};
  for (const row of rows) {
    if (!row.category || !isPresentable(row)) continue;
    const sido = row.region ? normalizeSido(row.region) : null;
    const key = sido ?? (row.region === "전국" ? "전국" : null);
    if (!key) continue;
    const bucket = (out[key] ??= {});
    bucket[row.category] = (bucket[row.category] ?? 0) + 1;
  }
  _regionCategoryCache.set(out);
  return out;
}

/**
 * 지역×상황 총정리의 목록 — 그 지역(시도·시군구 전용)과 **전국 공통**을 나눠 돌려준다.
 * 검색으로 "서울 출산 지원금"을 찾아온 사람은 지자체 사업과 전국 제도를 함께 보고 싶어 한다.
 * 카드에 쓰는 칸만 읽고(HUB_COLUMNS), 마감 임박 순으로 자른다.
 */
export async function listSummaryPrograms(
  sido: string,
  category: string,
  limits: { local?: number; national?: number } = {}
): Promise<{ local: ProgramRecord[]; national: ProgramRecord[] }> {
  const localLimit = Math.min(Math.max(limits.local ?? 24, 1), 60);
  const nationalLimit = Math.min(Math.max(limits.national ?? 12, 0), 40);
  const read = async (region: "sido" | "전국", limit: number): Promise<ProgramRecord[]> => {
    if (limit <= 0) return [];
    let query = publicDb()
      .from("programs")
      .select(HUB_COLUMNS)
      .eq("category", category)
      .in("status", VISIBLE_STATUS)
      .or(openEndFilter());
    query = region === "전국" ? query.eq("region", "전국") : query.in("region", sidoAliases(sido));
    const { data, error } = await query
      .order("application_end", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(limit + 10); // 거른 뒤에도 요청한 수를 채우게 여유를 둔다
    if (error) return [];
    return byDeadline(((data ?? []) as unknown as HubRow[]).filter(isPresentable))
      .slice(0, limit)
      .map(toProgramRecord);
  };
  const [local, national] = await Promise.all([read("sido", localLimit), read("전국", nationalLimit)]);
  const [localWithCounts, nationalWithCounts] = await Promise.all([
    withReviewCounts(local),
    withReviewCounts(national),
  ]);
  return { local: localWithCounts, national: nationalWithCounts };
}

/**
 * 한 시도의 분야별 건수만 (총정리 허브의 주변부 — 다른 상황 링크) — 격자에서 꺼내 쓴다.
 * 없으면 빈 객체(화면은 그 칸을 그리지 않는다).
 */
export async function regionCategoryCounts(sido: string): Promise<Record<string, number>> {
  const grid = await countProgramsByRegionCategory();
  return grid[normalizeSido(sido) ?? sido] ?? {};
}

// ── 통계 (SQL 집계 RPC) ─────────────────────────────────────

export interface StatRow {
  category: string | null;
  region: string | null;
  cnt: number;
}

export async function fetchProgramStats(): Promise<StatRow[]> {
  const { data, error } = await publicDb().rpc("program_stats");
  if (error) throw new Error(`program_stats RPC 실패: ${error.message}`);
  return (data ?? []) as StatRow[];
}

// ── blog_posts 조회 ─────────────────────────────────────────

export async function findPostBySlug(slug: string): Promise<BlogPostRow | null> {
  const { data, error } = await publicDb()
    .from("blog_posts")
    .select("*")
    .eq("slug", slug)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`blog_posts 조회 실패: ${error.message}`);
  return (data as BlogPostRow | null) ?? null;
}

/**
 * llms.txt 용 — 공개 지원사업 요약 목록 (최근 수집 순).
 *
 * 2026-12-12 점검: 상한이 300 이라 공개 591건 중 291건(49%)이 llms.txt 에 아예 없었다 —
 * 오래 수집된 글일수록 AI 에이전트에게 보이지 않았다(정렬이 collected_at desc 라 뒤에서 잘린다).
 * 지금 공개 글은 600건 남짓이므로 상한을 1000 으로 올려 전량 싣는다. 더 늘어나면
 * llms.txt 아래에 안내한 JSON API(/api/programs)로 offset 을 넘겨 받는 쪽이 본선이다.
 */
export async function listProgramsForLlms(limit = 5000): Promise<
  { name: string; slug: string; category: string | null; region: string | null; district: string | null; summary: string | null; amount: string | null; deadline: string | null; application_end: string | null }[]
> {
  // 1,000행씩 나눠 읽는다 — PostgREST max-rows(기본 1,000)가 .limit(limit) 을 조용히 자르기 때문.
  // 2026-12-14: 공개 글이 1,000건을 넘으면 llms-full.txt 아래쪽 글이 경고 없이 사라지는 문제를 막는다.
  // 2026-12-22: llms-full 300건씩 분할을 시작하며 기본 상한을 5,000건으로 올렸다(파일 20개 × 300건 = 6,000건 범위).
  type LlmsRow = { name: string; slug: string; category: string | null; region: string | null; district: string | null; summary: string | null; amount: string | null; deadline: string | null; application_end: string | null };
  const out: LlmsRow[] = [];
  for (let from = 0; out.length < limit; from += 1000) {
    const size = Math.min(1000, limit - out.length);
    const { data, error } = await publicDb()
      .from("programs")
      .select("name,slug,category,region,district,summary,amount,deadline,application_end")
      .in("status", VISIBLE_STATUS)
      .not("slug", "is", null)
      .or(openEndFilter())
      // 정렬이 흔들리지 않아야 다음 장이 겹치지 않는다 — 같은 collected_at 안에서는 slug 로 고정
      .order("collected_at", { ascending: false, nullsFirst: false })
      .order("slug", { ascending: true })
      .range(from, from + size - 1);
    if (error) throw new Error(`llms programs 조회 실패: ${error.message}`);
    const rows = (data ?? []) as LlmsRow[];
    out.push(...rows);
    if (rows.length < size) break;
  }
  return out
    .filter(isPresentable)
    .map(({ name, slug, category, region, district, summary, amount, deadline, application_end }) => ({
      name, slug, category, region, district, summary, amount, deadline, application_end,
    }));
}

/**
 * 상세 페이지 **서버 HTML** 용 — 같은 분야의 다른 지원 몇 건(제목 링크만 그린다).
 *
 * 2026-12-12 점검: 복지모아 상세는 같은 지역·추천 카드를 브라우저에서 그려(DetailRelated.tsx)
 * 초기 HTML 에 `/post/...` 내부 링크가 0개였다 — 크롤러가 상세에서 다른 상세로 이어지지 못하고
 * 체류·광고 노출도 JS 가 도는 방문자에게만 생겼다. 카드(무거움)는 그대로 브라우저에 두고,
 * **한 번의 가벼운 조회**로 제목 링크 몇 줄만 서버에서 그린다(Workers CPU 10ms 부담을 피한다).
 * 그래서 고르는 기준도 단순하다 — 같은 분야에서 마감이 가까운 순(점수식·후기 수 조회 없음).
 */
export async function listSameCategoryLinks(
  category: string | null | undefined,
  excludeSlug: string,
  limit = 6
): Promise<{ slug: string; name: string; region: string | null; district: string | null; deadline: string | null; application_end: string | null }[]> {
  if (!category) return [];
  const { data, error } = await publicDb()
    .from("programs")
    .select("slug,name,region,district,deadline,application_end")
    .eq("category", category)
    .in("status", VISIBLE_STATUS)
    .not("slug", "is", null)
    .neq("slug", excludeSlug)
    .or(openEndFilter())
    .order("application_end", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(limit + 4);
  if (error) return [];
  type LinkRow = { slug: string; name: string; region: string | null; district: string | null; deadline: string | null; application_end: string | null };
  return ((data ?? []) as LinkRow[])
    .filter((r) => !!r.slug && !!r.name && isPresentable(r))
    .slice(0, limit);
}

/**
 * 사이트맵·빌드용 — 공개 중이고 **아직 신청 가능한** 지원사업 slug·갱신일.
 * 마감된 글(종료일이 지난 글)은 목록에서 빠지므로 사이트맵에도 넣지 않는다(색인 요청과 화면의 기준을 맞춘다).
 */
export async function listSitemapPrograms(): Promise<{ slug: string; lastmod: string | null }[]> {
  // 2026-11-25: 캐시 없는 db() → publicDb(). 사이트맵 라우트 자체가 배포 때 생성돼 낡은 판 문제가 없다.
  // 2026-12-27: `.limit(5000)` 한 번 조회가 PostgREST max-rows(기본 1,000)에서 조용히 잘려 공개 1,014건 중
  // 오래된 18건이 사이트맵과 generateStaticParams 에서 빠졌다(첫 요청마다 Worker 가 상세를 다시 그림).
  // 1,000행씩 range 로 끝까지 읽는다(안전 상한 SITEMAP_MAX). 정렬은 created_at desc → slug asc → id asc.
  const SITEMAP_MAX = 20000;
  type SitemapRow = { slug: string; collected_at: string | null; source_updated_at: string | null; created_at: string | null; deadline: string | null; application_end: string | null };
  const rows = await readAllPages<SitemapRow>(
    (from, to) =>
      publicDb()
        .from("programs")
        .select("slug,collected_at,source_updated_at,created_at,deadline,application_end")
        .in("status", VISIBLE_STATUS)
        .not("slug", "is", null)
        .or(openEndFilter())
        // 최신 글부터 — 상세 페이지는 배포 때 이 목록을 전부 미리 그린다(post/[slug] 의 generateStaticParams,
        // 2026-12-20 부터 400건 상한 없음, 안전 상한 MAX_PRERENDER). 상한에 닿을 만큼 글이 늘면 앞에서부터
        // 그리므로, 순서가 없으면 새 글이 빠져 첫 요청에서 서버 렌더를 하다 503(Workers CPU 10ms) 위험을 다시 진다.
        .order("created_at", { ascending: false, nullsFirst: false })
        .order("slug", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    "사이트맵 programs",
    SITEMAP_MAX
  );
  if (rows.length >= SITEMAP_MAX) {
    console.warn(`[programs] 사이트맵 목록이 상한 ${SITEMAP_MAX}건에 닿았습니다 — SITEMAP_MAX 를 올려야 합니다`);
  }
  const seen = new Set<string>();
  return rows
    .filter(isPresentable)
    .filter((r) => (seen.has(r.slug) ? false : (seen.add(r.slug), true)))
    .map((r) => ({ slug: r.slug, lastmod: r.collected_at || r.source_updated_at || r.created_at || null }));
}

export async function listPublishedPosts(
  limit = 1000
): Promise<{ slug: string | null; published_at: string | null }[]> {
  const { data, error } = await publicDb()
    .from("blog_posts")
    .select("slug,published_at")
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(limit);
  if (error) return [];
  return (data ?? []) as { slug: string | null; published_at: string | null }[];
}

/**
 * 서식이 있는 공개 글의 슬러그 — 서식 다운로드 안내(`/post/[slug]/download`)를 배포 때 미리 그릴 대상.
 *
 * 2026-12-12: 그 화면의 generateStaticParams 가 공개 글 앞 400건을 그대로 넘겨, 서식이 없는 글까지
 * 전 칸(원문 HTML 포함)으로 읽고 그린 뒤 `notFound()` 로 버리고 있었다. 서식이 있는 글은 30여 건뿐이라,
 * **서식이 있는 글만** 골라 미리 그리면 배포마다 읽는 행 수가 크게 준다(나머지 글은 요청 때 그려진다).
 *
 * `guide->forms` 는 PostgREST 의 JSON 칸 조건이다(비즈모아 파이프라인이 `guide->reviews` 로 같은 문법을
 * 쓴다). 이 조건을 못 쓰는 DB(PostgREST 구버전 등)에서는 예외 대신 빈 목록을 준다 — 부르는 쪽이
 * 예전처럼 전체 목록으로 물러선다(화면이 비지 않는다).
 */
export async function listFormProgramSlugs(limit = 10000): Promise<string[]> {
  // 2026-12-27: `.limit(limit)` 한 번 조회는 PostgREST max-rows(기본 1,000)에서 잘린다 — 서식 글이 1,000건을
  // 넘으면 프리렌더 목록에서 빠진다. 1,000행씩 id 순으로 끝까지 읽는다(limit 은 안전 상한).
  const rows = await readAllPages<{ slug: string | null }>(
    (from, to) =>
      publicDb()
        .from("programs")
        .select("slug")
        .in("status", DETAIL_STATUS)
        .not("slug", "is", null)
        .not("guide->forms", "is", null)
        .order("id", { ascending: true })
        .range(from, to),
    "서식 programs",
    limit
  ).catch(() => null);
  if (rows === null) return [];
  return rows
    .map((r) => r.slug)
    .filter((s): s is string => !!s);
}

// ══════════════════════════════════════════════════════════
// 자격 매칭
// ══════════════════════════════════════════════════════════

/** eligible_programs RPC 가 돌려주는 한 행 */
export interface EligibleRow extends ProgramRow {
  /** eligible_programs RPC 가 함께 돌려준다 — 신규 판정에 쓰인다 */
  created_at?: string;
  elig_income_max: number | null;
  elig_income_min: number | null;
  elig_age_min: number | null;
  elig_age_max: number | null;
  elig_household_min: number | null;
  elig_household_max: number | null;
  elig_regions: string[] | null;
  elig_requires: string[] | null;
  elig_excludes: string[] | null;
  /** 공고문에만 적혀 자동 판정이 불가능한 요건 (migration 028 이전 DB 에는 없다) */
  elig_needs_check?: string[] | null;
  elig_confidence: string | null;
  elig_basis: string | null;
}

/** DB 컬럼 → Eligibility 객체 */
export function toEligibility(row: EligibleRow): Eligibility {
  const conf = row.elig_confidence;
  return {
    incomeMaxRatio: row.elig_income_max,
    incomeMinRatio: row.elig_income_min,
    ageMin: row.elig_age_min,
    ageMax: row.elig_age_max,
    householdMin: row.elig_household_min,
    householdMax: row.elig_household_max,
    regions: row.elig_regions,
    requires: (row.elig_requires ?? []) as ConditionKey[],
    excludes: (row.elig_excludes ?? []) as ConditionKey[],
    needsCheck: row.elig_needs_check ?? [],
    confidence: conf === "high" || conf === "medium" ? conf : "low",
    basis: row.elig_basis ?? undefined,
  };
}

/**
 * /me 후보 풀 — 하드 필터 없이 공개 중인 사업 전부.
 *
 * `eligible_programs` RPC 는 소득·지역·조건을 SQL 에서 먼저 걸러 버려서, 걸린 사업은 화면에서
 * 이유도 없이 사라진다. /me 는 판정을 전부 `matchEligibility` 한 곳에서 하고 '제외'도 이유와 함께
 * 보여 줘야 하므로, 거르지 않은 목록을 받아 온다. 공개 글이 수천 건이 되면 최신 순으로 잘린다.
 */
const MATCH_POOL_COLUMNS = [
  "id", "name", "category", "target", "amount", "summary", "apply_method", "deadline", "application_end",
  "url", "slug", "region", "district", "status", "created_at",
  "elig_income_max", "elig_income_min", "elig_age_min", "elig_age_max",
  "elig_household_min", "elig_household_max", "elig_regions", "elig_requires", "elig_excludes",
  "elig_confidence", "elig_basis",
].join(",");

/** 028 마이그레이션 전 DB — 컬럼이 없다고 매 요청 실패하지 않게 한 번만 확인한다 */
let _needsCheckColumnMissing = false;

export async function fetchMatchPool(limit = 600): Promise<EligibleRow[]> {
  const columns = _needsCheckColumnMissing ? MATCH_POOL_COLUMNS : `${MATCH_POOL_COLUMNS},elig_needs_check`;
  // 2026-12-12: db()(캐시 없음) → publicDb(). /api/match 는 화면 카드(VerdictValue)가 조건을 바꿀 때마다이고
  // 비로그인 방문도 부를 수 있다. 그때마다 공개 글 600행(행당 수 KB)을 Supabase 에서 다시 읽어 전송량이 컸다.
  // 공고는 하루 한 번(수집·재배포)만 바뀌고 배포마다 캐시 키가 바뀌므로, 공개 데이터 공통 캐시(PUBLIC_REVALIDATE)를
  // 쒸워 배포 전까지 한 번만 읽는다. 회원 프로필(getProfile)은 그대로 db()(캐시 없음)다.
  const { data, error } = await publicDb()
    .from("programs")
    .select(columns)
    .in("status", VISIBLE_STATUS)
    .or(openEndFilter())
    .order("created_at", { ascending: false })
    .limit(limit);
  if (!error)
    return ((data ?? []) as unknown as (EligibleRow & { application_end?: string | null })[]).filter(
      (r) => isPresentable(r)
    );

  if (!_needsCheckColumnMissing) {
    // 컬럼이 없으면(028 이전) needs_check 만 빈 값으로 두고 판정한다 — 화면과 파이프라인은 살아 있다
    _needsCheckColumnMissing = true;
    console.warn("[match] programs.elig_needs_check 없음 — 028 마이그레이션 전 DB:", error.message);
    return fetchMatchPool(limit);
  }
  throw new Error(`programs 조회 실패: ${error.message}`);
}

/**
 * 프로필에 해당할 가능성이 있는 사업 후보를 가져온다.
 * 하드 필터는 SQL이, "왜 해당하는지"의 설명은 matchEligibility 가 만든다.
 */
export async function fetchEligibleCandidates(
  args: {
    incomeRatio: number | null;
    householdSize: number;
    region: string | null;
    conditions: ConditionKey[];
    limit?: number;
  }
): Promise<EligibleRow[]> {
  const { data, error } = await db().rpc("eligible_programs", {
    p_income_ratio: args.incomeRatio,
    // 나이는 SQL 에서 거르지 않는다 — 만 나이와 연 나이를 둘 다 봐야 하는데(lib/age.ts)
    // RPC 는 숫자 하나만 받아서 경계에 걸린 사람을 잘라 버린다. 판정은 matchEligibility 가 한다.
    // ponytail: 사업이 수천 건이 되어 p_limit 에 밀리면 그때 RPC 에 나이 범위 2개를 넘긴다
    p_age: null,
    p_household: args.householdSize,
    p_region: args.region,
    p_conditions: args.conditions,
    p_limit: args.limit ?? 60,
  });
  if (error) throw new Error(`eligible_programs RPC 실패: ${error.message}`);
  return (data ?? []) as EligibleRow[];
}

/**
 * 시군구 허브 — generateMetadata 와 본문이 같은 요청에서 각각 부르므로 React cache() 로 한 번만 조회한다.
 * (2026-12-26: 동적 라우트로 남아 있던 /region/[sido]/[sigungu] 가 요청마다 이 조회를 두 번 해 Worker CPU 를 넘겼다)
 */
export const listProgramsBySigungu = cache(async function listProgramsBySigungu(
  sido: string,
  sigungu: string
): Promise<{ local: ProgramRecord[]; sidoWide: ProgramRecord[] }> {
  const regions = sidoAliases(sido);
  // 2026-12-27: `.limit(2000)` 한 번 조회는 PostgREST max-rows(1,000)에서 잘린다 — 1,000행씩 id 순으로 끝까지 읽는다.
  const rows = await readAllPages<HubRow>(
    (from, to) =>
      publicDb()
        .from("programs")
        .select(HUB_COLUMNS)
        .in("region", regions)
        .in("status", VISIBLE_STATUS)
        .or(openEndFilter())
        .order("application_end", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: false, nullsFirst: false })
        .order("id", { ascending: true })
        .range(from, to),
    "시군구 programs"
  );
  const open = byDeadline(uniqueById(rows)).filter(isPresentable);
  // 두 목록에 id 가 겹치지 않는다(같은 행을 두 번 넣지 않는다) — 한 번에 세어 나눠 담는다
  const local = open.filter((r) => districtMatches(r.district, sigungu)).map(toProgramRecord);
  const sidoWide = open.filter((r) => isSidoWide(r.district)).map(toProgramRecord);
  const counted = await withReviewCounts([...local, ...sidoWide]);
  return { local: counted.slice(0, local.length), sidoWide: counted.slice(local.length) };
});

/**
 * 시도별 시군구 전용 사업 수 — { 경남: { 의령군: 1, "": 3 } }. 표기("고성")는 목록 이름("고성군")으로 맞춘다.
 * 빈 키("")는 시군구 없이 시도 전체 대상인 사업 수.
 */
export async function countProgramsByDistrict(): Promise<Record<string, Record<string, number>>> {
  // 2026-12-27: `.limit(5000)` 한 번 조회는 PostgREST max-rows(기본 1,000)에서 조용히 잘려 시군구 건수가
  // 과소했다. 1,000행씩 id 순으로 끝까지 읽는다.
  const rows = await readAllPages<{ region: string | null; district: string | null; slug: string | null; deadline: string | null; application_end: string | null }>(
    (from, to) =>
      publicDb()
        .from("programs")
        .select("region,district,slug,deadline,application_end")
        .in("status", VISIBLE_STATUS)
        .order("id", { ascending: true })
        .range(from, to),
    "시군구별 programs"
  ).catch(() => null);
  if (rows === null) return {};
  const out: Record<string, Record<string, number>> = {};
  for (const r of rows) {
    const end = deadlineEnd(r.application_end, r.deadline);
    if (end && daysUntil(end) < 0) continue; // 허브 페이지와 같이 마감 지난 사업은 세지 않는다
    if (isMergedDuplicateSlug(r.slug)) continue; // 대표 글에 합친 중복 글도 세지 않는다
    const sido = r.region ? normalizeSido(r.region) : null;
    if (!sido || sido === "전국") continue;
    const name = isSidoWide(r.district) ? "" : sigunguListFor(sido).find((s) => districtMatches(r.district, s));
    if (name === undefined) continue;
    (out[sido] ??= {})[name] = (out[sido][name] ?? 0) + 1;
  }
  return out;
}

/** RSS·새 소식용 — 최근 등록 순 (name·summary·slug·created_at). 마감된 글은 뺀다 */
export async function listRecentPrograms(limit = 30): Promise<(ProgramRecord & { createdAt: string | null })[]> {
  const { data, error } = await publicDb()
    .from("programs")
    .select(HUB_COLUMNS)
    .in("status", VISIBLE_STATUS)
    .or(openEndFilter())
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`최근 programs 조회 실패: ${error.message}`);
  return ((data ?? []) as unknown as HubRow[])
    .filter(isPresentable)
    .map((r) => ({ ...toProgramRecord(r), createdAt: r.created_at ?? null }));
}

/**
 * 지금 신청 가능한 모음(/open) 재료 — 아직 신청 가능한 공개 글을 마감임박 순으로 읽는다.
 * 배포 때 한 번 읽어 정적 HTML 로 만든다(revalidate=false). 홈·지역 허브와 같은 기준(상태+종료일).
 *
 * 2026-12-13: 한 번에 `.limit(600)` 으로 읽던 것을 나눠 읽기(range)로 바꿨다. 공개 글이 600건을 넘자
 * 마감일이 없는 상시 공고(정렬상 맨 뒤)가 통째로 잘려 `/api/stats`·`/open`(597)과 사이트맵(607)이
 * 갈렸다. 한 쿼리로 다 읽으면 PostgREST 기본 상한(1,000행)에 다시 걸리므로, 상한에 닿기 전까지
 * 1,000건씩 이어 읽는다. 세는 곳(stats)과 보여 주는 곳(/open)이 여전히 이 함수 하나를 쓰므로
 * 두 화면의 건수는 같은 목록에서 나온다.
 *  - 정렬에 id 를 덧붙인다: 페이지 경계에서 같은 행이 두 번 오거나 빠지지 않게(정렬 키가 같을 때 순서 고정)
 *  - 행이 상한을 넘으면 마지막 페이지에서 멈추고, 잘렸다는 사실이 조용히 묻히지 않게 로그를 남긴다
 */
export async function listOpenHubPrograms(limit = OPEN_HUB_LIMIT): Promise<ProgramRow[]> {
  const PAGE = 1000;
  const rows: HubRow[] = [];
  for (let from = 0; from < limit; from += PAGE) {
    const to = Math.min(from + PAGE, limit) - 1;
    const { data, error } = await publicDb()
      .from("programs")
      .select(HUB_COLUMNS)
      .in("status", VISIBLE_STATUS)
      .or(openEndFilter())
      .order("application_end", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to);
    if (error) throw new Error(`신청 가능 programs 조회 실패: ${error.message}`);
    const batch = (data ?? []) as unknown as HubRow[];
    rows.push(...batch);
    if (batch.length < to - from + 1) return byDeadline(uniqueById(rows).filter(isPresentable));
  }
  // 상한(OPEN_HUB_LIMIT)까지 꽉 찼다 — 이보다 글이 많아지면 또 잘린다. 숫자가 조용히 틀리지 않게 남긴다
  console.warn(`[programs] /open·통계 목록이 상한 ${limit}건에 닿았습니다 — OPEN_HUB_LIMIT 를 올려야 합니다`);
  return byDeadline(uniqueById(rows).filter(isPresentable));
}

export type FreshKind = "new" | "refreshed";

/**
 * 새 소식 — '새 공고'(최근 days 일 안에 공고·접수가 시작된 사업)와 '새로 정리'(공고는 오래됐지만 사이트에 최근 올린 사업)를 나눈다.
 * 예전에는 사이트 등록일만 봐서 2025년 시작 사업·상시 제도가 '이번 주 새 지원' 으로 보였다.
 */
export async function listLatestAndClosing(days = 7): Promise<{
  fresh: (ProgramRecord & { kind: FreshKind })[];
  closing: (ProgramRecord & { dday: number })[];
  /** 목록은 30건에서 자르지만 건수는 전체 — 홈 '이번 주' 칸이 쓴다 */
  freshTotal: number;
  closingTotal: number;
}> {
  // 2026-12-27: `.limit(1000)` 한 번 조회는 PostgREST max-rows(1,000)에 그대로 걸려 — 공개 글이 1,000을
  // 넘은 날 '이번 주' freshTotal·closingTotal 이 모자랐다. 1,000행씩 id 순으로 끝까지 읽는다.
  const all = await readAllPages<HubRow>(
    (from, to) =>
      publicDb()
        .from("programs")
        .select(HUB_COLUMNS)
        .in("status", VISIBLE_STATUS)
        .or(openEndFilter())
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to),
    "새 소식 programs"
  );
  // 마감된 글은 '새 소식'에도 넣지 않는다 — status='expired' 와 종료일을 둘 다 본다
  const rows = uniqueById(all).filter(isPresentable);
  const cutoff = freshCutoff(new Date(), days);
  const recentDate = (v?: string | null) => !!v && /^\d{4}-\d{2}-\d{2}/.test(v) && Date.parse(v.slice(0, 10)) >= cutoff;
  const isNew = (r: HubRow) => recentDate(r.application_start) || recentDate(r.registered_at);
  // 새 소식인가(등록·공고 시작·출처 등록 중 하나라도 최근)는 /open 과 **같은 함수**(lib/open-hub.ts)로 본다.
  // 사이트 등록일만 보던 때와 /open 이 마감일 있는 글만 세던 때에는 같은 "이번 주 새로 올라온 지원" 이 235와 11 로 갈렸다(2026-12-11)
  const freshAll = rows
    .filter((r) => freshAtOf(r, cutoff) !== null)
    .map((r) => ({ ...toProgramRecord(r), kind: (isNew(r) ? "new" : "refreshed") as FreshKind }))
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "new" ? -1 : 1));
  const fresh = freshAll.slice(0, 30);
  const closingAll = byDeadline(rows)
    .map((r) => {
      const end = deadlineEnd(r.application_end, r.deadline);
      return { r, dday: end ? daysUntil(end) : null };
    })
    .filter((x): x is { r: HubRow; dday: number } => x.dday !== null && x.dday >= 0 && x.dday <= days);
  const closing = closingAll
    .slice(0, 30)
    .map(({ r, dday }) => ({ ...toProgramRecord(r), dday }));
  // 카드의 `후기 N` 배지 — 두 목록을 한 번에 세어 나눠 담는다(마감 임박·새 소식 목록에는 겹칠 수 있어 id 로 센다)
  const counted = await withReviewCounts([...fresh, ...closing]);
  return {
    fresh: counted.slice(0, fresh.length) as (ProgramRecord & { kind: FreshKind })[],
    closing: counted.slice(fresh.length) as (ProgramRecord & { dday: number })[],
    freshTotal: freshAll.length,
    closingTotal: closingAll.length,
  };
}

// ── 변경 이력 (gov-data publish/collect 가 기록) ─────────────────

export interface ProgramChange {
  field: string;
  before: string | null;
  after: string | null;
  changed_at: string;
}

/** 공개 중인 사업의 원문 변경 이력 — 최근 순 */
export async function listProgramChanges(programId: string, limit = 5): Promise<ProgramChange[]> {
  const { data, error } = await publicDb()
    .from("program_changes")
    .select("field,before,after,changed_at")
    .eq("program_id", programId)
    .order("changed_at", { ascending: false })
    .limit(limit);
  if (error) return [];
  return (data ?? []) as ProgramChange[];
}

// ── refine_rules (2차 가공 규칙 — 운영자 화면이 읽고 쓴다, 개인 데이터 아님이지만 쓰기라 db()) ──

export interface RefineRuleRow {
  id: number;
  body: string;
  version: string;
  note: string | null;
  is_current: boolean;
  created_by: string | null;
  created_at: string;
}

export async function getCurrentRules(): Promise<RefineRuleRow | null> {
  const { data, error } = await db().from("refine_rules").select("*").eq("is_current", true).limit(1).maybeSingle();
  if (error) throw new Error(`refine_rules 조회 실패: ${error.message}`);
  return (data as RefineRuleRow | null) ?? null;
}

export async function listRulesHistory(limit = 20): Promise<Omit<RefineRuleRow, "body">[]> {
  const { data, error } = await db()
    .from("refine_rules")
    .select("id,version,note,is_current,created_by,created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`refine_rules 이력 조회 실패: ${error.message}`);
  return (data ?? []) as Omit<RefineRuleRow, "body">[];
}

export async function getRulesVersion(id: number): Promise<RefineRuleRow | null> {
  const { data, error } = await db().from("refine_rules").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`refine_rules 버전 조회 실패: ${error.message}`);
  return (data as RefineRuleRow | null) ?? null;
}

/** 새 버전을 현재로 — 이전 현재 행은 이력으로 (MCP store.rules_insert 와 같은 순서) */
export async function saveRules(body: string, version: string, note: string, createdBy: string): Promise<RefineRuleRow> {
  const { error: demote } = await db().from("refine_rules").update({ is_current: false }).eq("is_current", true);
  if (demote) throw new Error(`refine_rules 이전 버전 내리기 실패: ${demote.message}`);
  const { data, error } = await db()
    .from("refine_rules")
    .insert({ body, version, note, is_current: true, created_by: createdBy })
    .select("*")
    .single();
  if (error) throw new Error(`refine_rules 저장 실패: ${error.message}`);
  return data as RefineRuleRow;
}

// ── 운영자 화면용 집계 (쓰기 없음, 캐시 없는 db() — 운영자는 최신 숫자를 봐야 한다) ──

export interface AdminOverview {
  /** visible = 화면에 나가는 기준(/api/stats 와 같은 값) · hidden = 그 기준에서 빠진 행(마감 지남·중복·slug 없음) */
  programs: { visible: number; hidden: number; refined: number; withGuide: number; closingSoon: number; byCategory: Record<string, number> };
  staging: { bySourceStage: Record<string, Record<string, number>>; total: number };
  sync: { source: string; last_success: string | null; last_error: string | null }[];
  members: { total: number; withProfile: number; emailNotify: number };
  rules: { version: string; created_at: string } | null;
  recentChanges: { program_id: string; name: string | null; field: string; changed_at: string }[];
}

/**
 * 1,000행씩 끝까지 읽는다 — PostgREST 의 max-rows(기본 1,000)에서 조용히 잘리지 않게.
 *
 * 운영자 화면 숫자와 공개 목록(사이트맵·지역×분야 건수·시군구 허브·서식 목록·새 소식) 모두 이 도우미로 읽는다.
 * 2026-12-27: 공개 목록 6개가 `.limit(5000)`·`.limit(1000)` 한 번 조회를 써서 1,000행에서 잘리고 있었다.
 * 한 번에 다 읽지 않고 나눠 읽으면 egress·응답 메모리 모두 작다. 받은 행이 요청한 장보다 적으면 끝 —
 * 그때까지 모은 것을 돌려준다. 부르는 쪽의 page 는 반드시 id 같은 고정 키까지 정렬해야 장이 겹치지 않는다.
 */
async function readAllPages<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
  what: string,
  cap = 60000
): Promise<T[]> {
  const PAGE = 1000;
  const out: T[] = [];
  for (let from = 0; out.length < cap; from += PAGE) {
    const size = Math.min(PAGE, cap - out.length);
    const { data, error } = await page(from, from + size - 1);
    if (error) throw new Error(`${what} 조회 실패: ${error.message}`);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < size) break;
  }
  return out;
}

// ── 운영자 집계 캐시 (2026-12-16 점검) ────────────────────────
// Workers 무료 플랜 CPU 10ms — /admin 은 매 요청마다 programs(수백 행)·program_staging(9천 행대)를
// 1,000행씩 끝까지 읽어 JSON 을 파싱했다(왕복 10번 + 객체 9천 개). 그것만으로 CPU 를 넘겨 간헐
// '자원 한도 초과'가 났다(오늘 4건). 집계는 1분 캐시한다 — 화면 숫자가 1분 늦을 뿐이다.
// 운영자가 바로 최신 숫자를 봐야 하면 ?fresh=1 로 부른다(getAdminOverview({ fresh: true })).
const ADMIN_OVERVIEW_TTL_MS = 60_000;
const overviewCache = ttlCache<AdminOverview>(ADMIN_OVERVIEW_TTL_MS);

/** 테스트에서 캐시를 비울 때 */
export function resetAdminOverviewCacheForTests(): void {
  overviewCache.reset();
}

export async function getAdminOverview(opts: { fresh?: boolean } = {}): Promise<AdminOverview> {
  const hit = overviewCache.get(opts.fresh);
  if (hit) return hit;
  try {
    const value = await loadAdminOverview();
    overviewCache.set(value);
    return value;
  } catch (err) {
    // 잠깐의 DB 오류로 운영자 화면을 통째로 비우지 않는다 — 있는 숫자는 보여 준다
    const stale = overviewCache.peek();
    if (stale) return stale;
    throw err;
  }
}

async function loadAdminOverview(): Promise<AdminOverview> {
  const d = db();
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const weekLater = new Date(Date.now() + 9 * 3600e3 + 7 * 864e5).toISOString().slice(0, 10);
  // 2026-12-14 점검: 예전에는 `.limit(5000)`/`.limit(20000)` 으로 한 번에 읽었는데, PostgREST 의
  // max-rows(기본 1,000)에서 잘려 /admin 이 "수집 창고 총 1,000건"·"영구 스킵 0" 처럼 **틀린 숫자**를
  // 보여 줬다(실제 staging 9,224건). 이제 1,000행씩 끝까지 읽어 센다. 칸은 가벼운 것만 고른다 —
  // guide(행당 수십 KB)는 refined·withGuide 를 셀 때만 head count 로 따로 센다(행을 받지 않는다).
  const [programs, staging, sync, members, profiles, notify, rules, changes, refined, withGuide] = await Promise.all([
    readAllPages<{ slug: string | null; category: string | null; application_end: string | null; deadline: string | null }>(
      (from, to) =>
        d.from("programs").select("slug,category,application_end,deadline").in("status", VISIBLE_STATUS).order("id", { ascending: true }).range(from, to),
      "programs"
    ),
    readAllPages<{ source: string; stage: string }>(
      (from, to) => d.from("program_staging").select("source,stage").order("source", { ascending: true }).order("source_id", { ascending: true }).range(from, to),
      "program_staging"
    ),
    d.from("sync_state").select("source,last_success,last_error"),
    d.from("members").select("id", { count: "exact", head: true }),
    d.from("user_profiles").select("member_id", { count: "exact", head: true }),
    d.from("members").select("id", { count: "exact", head: true }).eq("email_notify", true),
    d.from("refine_rules").select("version,created_at").eq("is_current", true).maybeSingle(),
    d.from("program_changes").select("program_id,field,changed_at,programs(name)").order("changed_at", { ascending: false }).limit(8),
    d.from("programs").select("id", { count: "exact", head: true }).in("status", VISIBLE_STATUS).not("slug", "is", null).not("summary", "is", null),
    d.from("programs").select("id", { count: "exact", head: true }).in("status", VISIBLE_STATUS).not("slug", "is", null).not("guide", "is", null),
  ]);
  // 2026-12-10 점검: /admin "공개 중인 사업" 548 vs /api/stats 546. 화면(홈·/open)은
  // status 만이 아니라 **주소(slug)가 있고 마감이 지나지 않은** 글을 세므로, 여기서도 같은 기준을 쓴다.
  // 차이는 hidden 으로 따로 보여 준다(0 이 아니면 왜 차이가 나는지 화면에서 보인다).
  const rows = programs.filter((r) => !!r.slug && isPresentable(r));
  const byCategory: Record<string, number> = {};
  let closingSoon = 0;
  for (const r of rows) {
    byCategory[r.category ?? "기타복지"] = (byCategory[r.category ?? "기타복지"] ?? 0) + 1;
    const end = deadlineEnd(r.application_end, r.deadline);
    if (end && end >= today && end <= weekLater) closingSoon += 1;
  }
  const bySourceStage: Record<string, Record<string, number>> = {};
  for (const s of staging) {
    (bySourceStage[s.source] ??= {})[s.stage] = (bySourceStage[s.source][s.stage] ?? 0) + 1;
  }
  type ChangeRow = { program_id: string; field: string; changed_at: string; programs: { name: string | null } | { name: string | null }[] | null };
  return {
    programs: {
      visible: rows.length,
      hidden: programs.length - rows.length,
      refined: refined.count ?? 0,
      withGuide: withGuide.count ?? 0,
      closingSoon,
      byCategory,
    },
    staging: { bySourceStage, total: staging.length },
    sync: (sync.data ?? []) as AdminOverview["sync"],
    members: { total: members.count ?? 0, withProfile: profiles.count ?? 0, emailNotify: notify.count ?? 0 },
    rules: (rules.data as AdminOverview["rules"]) ?? null,
    recentChanges: ((changes.data ?? []) as unknown as ChangeRow[]).map((c) => ({
      program_id: c.program_id,
      name: Array.isArray(c.programs) ? c.programs[0]?.name ?? null : c.programs?.name ?? null,
      field: c.field,
      changed_at: c.changed_at,
    })),
  };
}
