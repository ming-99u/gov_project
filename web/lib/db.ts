/**
 * Supabase 데이터 접근 계층
 *
 * DB는 영문 컬럼(programs / blog_posts / members / alert_settings)을 쓰고,
 * UI 컴포넌트는 아직 Airtable 시절의 한글 키({ id, fields: { 사업명 ... } })를 기대합니다.
 * 그 간극을 이 파일의 매퍼가 흡수합니다. UI를 영문 키로 정리하면 매퍼만 걷어내면 됩니다.
 */
import { db, publicDb, sanitizeSearchTerm } from "./supabase";
import { normalizeSido, regionalScope, sidoAliases } from "./regions";
import { districtAliases, sigunguListFor } from "./sigungu";
import { daysUntil, deadlineEnd } from "./deadline";
import type { ConditionKey, Eligibility, Profile } from "./eligibility";

const VISIBLE_STATUS = ["published", "draft"];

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

export interface MemberRow {
  id: string;
  name: string | null;
  email: string;
  phone: string | null;
  password_hash: string | null;
  active: boolean | null;
  social_provider: string | null;
  social_id: string | null;
  email_notify: boolean | null;
  sms_notify: boolean | null;
  last_login_at: string | null;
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
const SEARCH_FIELDS = ["name", "target", "category", "region", "district", "apply_method"];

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
  "id,name,category,target,amount,summary,apply_method,deadline,url,slug,region,district,status";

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
  const base = () => {
    let q = publicDb().from("programs").select(PROGRAM_LIST_COLUMNS).in("status", VISIBLE_STATUS);
    if (params.cat) q = q.eq("category", params.cat);
    for (const term of searchTerms(params.q)) {
      q = q.or(SEARCH_FIELDS.map((f) => `${f}.ilike.%${term}%`).join(","));
    }
    return q;
  };
  // 정렬 — 마감 임박순은 마감 없는(상시) 건을 뒤로. 그 밖에는 최신 등록순
  const ordered = <Q extends { order: (c: string, o: { ascending: boolean; nullsFirst?: boolean }) => Q }>(q: Q): Q => {
    if (params.sort === "name") return q.order("name", { ascending: true });
    if (params.sort === "deadline") return q.order("application_end", { ascending: true, nullsFirst: false }).order("created_at", { ascending: false });
    return q.order("created_at", { ascending: false });
  };

  let rows: ProgramRow[];
  const scopeDistrict = params.includeCommon && params.region ? (params.sigungu || "") : "";
  if (params.includeCommon && params.region) {
    // 지역을 고른 목적은 "우리 동네 것부터" — 지역 전용을 먼저, 전국 공통을 그 뒤에 묶어서 한 목록으로 페이지를 넘긴다.
    // (한 쿼리의 .or() 로는 그룹 순서를 보장할 수 없어 두 번 조회해 이어 붙인다)
    const safeDistrict = /^[가-힣a-zA-Z0-9\s]{1,40}$/.test(scopeDistrict) ? scopeDistrict : "";
    const localOf = <Q extends { in: (c: string, v: string[]) => Q; or: (f: string) => Q }>(q: Q): Q => {
      q = q.in("region", sidoAliases(params.region!));
      return safeDistrict ? q.or(`district.eq.${safeDistrict},district.is.null,district.eq.,district.eq.전체`) : q;
    };
    // 지역 전용 건수 — 전국 공통 쿼리의 시작 위치(offset)를 맞추는 데 쓴다 (같은 분야·검색 조건)
    let countQ = publicDb().from("programs").select("id", { count: "exact", head: true }).in("status", VISIBLE_STATUS);
    if (params.cat) countQ = countQ.eq("category", params.cat);
    for (const term of searchTerms(params.q)) countQ = countQ.or(SEARCH_FIELDS.map((f) => `${f}.ilike.%${term}%`).join(","));
    const { count, error: countError } = await localOf(countQ);
    if (countError) throw new Error(`programs 건수 조회 실패: ${countError.message}`);
    const localTotal = count ?? 0;

    const want = pageSize + 1; // 다음 페이지 존재 여부용 1건 더
    const local: ProgramRow[] = from < localTotal
      ? (((await ordered(localOf(base())).range(from, from + want - 1)).data ?? []) as unknown as ProgramRow[])
      : [];
    const remaining = want - local.length;
    let common: ProgramRow[] = [];
    if (remaining > 0) {
      const cFrom = Math.max(0, from - localTotal);
      const { data, error } = await ordered(base().eq("region", "전국")).range(cFrom, cFrom + remaining - 1);
      if (error) throw new Error(`programs 조회 실패: ${error.message}`);
      common = (data ?? []) as unknown as ProgramRow[];
    }
    rows = [...local, ...common];
  } else {
    let query = base();
    if (params.region) query = query.in("region", sidoAliases(params.region));
    if (params.sigungu) query = query.eq("district", params.sigungu);
    const { data, error } = await ordered(query).range(from, from + pageSize);
    if (error) throw new Error(`programs 조회 실패: ${error.message}`);
    rows = (data ?? []) as unknown as ProgramRow[];
  }

  const hasNext = rows.length > pageSize;
  const page = hasNext ? rows.slice(0, pageSize) : rows;

  return {
    records: page.map(toProgramRecord),
    ...(hasNext ? { offset: String(from + pageSize) } : {}),
  };
}

export async function findProgramBySlug(slug: string): Promise<ProgramRow | null> {
  const { data, error } = await publicDb()
    .from("programs")
    .select("*")
    .eq("slug", slug)
    .in("status", VISIBLE_STATUS)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`programs 조회 실패: ${error.message}`);
  return (data as ProgramRow | null) ?? null;
}

// ── 지역 허브·새 소식 허브 (5분 캐시 publicDb) ───────────────────

const HUB_COLUMNS = `${PROGRAM_LIST_COLUMNS},application_end,application_start,registered_at,created_at`;
type HubRow = ProgramRow & { application_end?: string | null; created_at?: string | null };

/** 마감이 가까운 순 — 날짜가 있는 사업 먼저, 상시·날짜 없음은 뒤로 */
function byDeadline(rows: HubRow[]): HubRow[] {
  const end = (r: HubRow) => deadlineEnd(r.application_end, r.deadline) ?? "9999-12-31";
  return [...rows].sort((a, b) => end(a).localeCompare(end(b)));
}


/**
 * 같은 지역의 다른 지원 — 시군구가 있으면 그 시군구(및 시도 전체), 없으면 시도. 마감 가까운 순, 마감 지난 것 제외.
 * 전국 사업은 호출하지 않는다 (의미 없음).
 */
export async function listSameRegionPrograms(
  region: string,
  district: string | null | undefined,
  excludeSlug: string,
  limit = 4
): Promise<ProgramRecord[]> {
  const sido = normalizeSido(region);
  if (!sido || sido === "전국") return [];
  const { data, error } = await publicDb()
    .from("programs")
    .select(HUB_COLUMNS)
    .in("region", sidoAliases(sido))
    .neq("slug", excludeSlug)
    .in("status", VISIBLE_STATUS)
    .limit(500);
  if (error) return [];
  const rows = (data ?? []) as unknown as HubRow[];
  const open = byDeadline(rows).filter((r) => {
    const end = deadlineEnd(r.application_end, r.deadline);
    return !end || daysUntil(end) >= 0;
  });
  const d = (district ?? "").trim();
  const same = d && d !== "전체" ? open.filter((r) => districtMatches(r.district, d) || isSidoWide(r.district)) : open;
  return same.slice(0, limit).map(toProgramRecord);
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
    .order("application_end", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(limit + excludeSlugs.length);
  if (error) throw new Error(`programs 폴백 조회 실패: ${error.message}`);
  const skip = new Set(excludeSlugs);
  return ((data ?? []) as ProgramRow[]).filter((r) => r.slug && !skip.has(r.slug)).slice(0, limit).map(toProgramRecord);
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
    .limit(limit);
  if (error) return [];
  return ((data ?? []) as unknown as ProgramRow[]).map(toProgramRecord);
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
    .in("status", VISIBLE_STATUS);
  if (category) query = query.eq("category", category);

  const { data, error } = await query.order("deadline", { ascending: true }).limit(limit);
  if (error) throw new Error(`지역별 programs 조회 실패: ${error.message}`);
  return ((data ?? []) as unknown as ProgramRow[]).map(toProgramRecord);
}

/** 분야 페이지 목록 — 마감 임박·최신 순 */
export async function listProgramsByCategory(category: string, limit = 100): Promise<ProgramRecord[]> {
  const { data, error } = await publicDb()
    .from("programs")
    .select(PROGRAM_LIST_COLUMNS)
    .eq("category", category)
    .in("status", VISIBLE_STATUS)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`분야별 programs 조회 실패: ${error.message}`);
  return ((data ?? []) as unknown as ProgramRow[]).map(toProgramRecord);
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
  return ((data ?? []) as unknown as Row[])
    .filter((r) => r.programs)
    .map((r) => ({
      ...toProgramRecord(r.programs!),
      applicationEnd: r.programs!.application_end,
      bookmarkedAt: r.created_at,
    }));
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
  return rows
    .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
    .map((r) => ({ ...toProgramRecord(r), applicationEnd: r.application_end, bookmarkedAt: "" }));
}

/** 지역 페이지의 카테고리별 건수 */
export async function countProgramsByCategoryInRegion(
  sido: string
): Promise<Record<string, number>> {
  const { data, error } = await publicDb()
    .from("programs")
    .select("category")
    .in("region", sidoAliases(sido))
    .in("status", VISIBLE_STATUS)
    .limit(1000);
  if (error) return {};
  return ((data ?? []) as { category: string | null }[]).reduce<Record<string, number>>(
    (acc, r) => {
      if (r.category) acc[r.category] = (acc[r.category] || 0) + 1;
      return acc;
    },
    {}
  );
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

/** llms.txt 용 — 공개 지원사업 요약 목록 (최근 수집 순) */
export async function listProgramsForLlms(limit = 300): Promise<
  { name: string; slug: string; category: string | null; region: string | null; district: string | null; summary: string | null }[]
> {
  const { data, error } = await publicDb()
    .from("programs")
    .select("name,slug,category,region,district,summary")
    .in("status", VISIBLE_STATUS)
    .not("slug", "is", null)
    .order("collected_at", { ascending: false, nullsFirst: false })
    .limit(limit);
  if (error) throw new Error(`llms programs 조회 실패: ${error.message}`);
  return (data ?? []) as { name: string; slug: string; category: string | null; region: string | null; district: string | null; summary: string | null }[];
}

/** 사이트맵용 — 공개 중인 지원사업 slug·갱신일 */
export async function listSitemapPrograms(): Promise<{ slug: string; lastmod: string | null }[]> {
  const { data, error } = await publicDb()
    .from("programs")
    .select("slug,collected_at,source_updated_at,created_at")
    .in("status", VISIBLE_STATUS)
    .not("slug", "is", null)
    .limit(5000);
  if (error) throw new Error(`사이트맵 programs 조회 실패: ${error.message}`);
  return ((data ?? []) as { slug: string; collected_at: string | null; source_updated_at: string | null; created_at: string | null }[])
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

// ── members ────────────────────────────────────────────────

export async function findMemberByEmail(email: string): Promise<MemberRow | null> {
  const { data, error } = await db()
    .from("members")
    .select("*")
    .eq("email", email)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`members 조회 실패: ${error.message}`);
  return (data as MemberRow | null) ?? null;
}

export async function findMemberBySocial(
  provider: string,
  socialId: string
): Promise<MemberRow | null> {
  const { data, error } = await db()
    .from("members")
    .select("*")
    .eq("social_provider", provider)
    .eq("social_id", socialId)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`members 소셜 조회 실패: ${error.message}`);
  return (data as MemberRow | null) ?? null;
}

export async function createMember(input: {
  /** 카카오는 이메일 동의를 안 받으면 주지 않으므로 null 을 허용한다 */
  email: string | null;
  name: string;
  phone?: string | null;
  passwordHash?: string | null;
  socialProvider?: string;
  socialId?: string | null;
  /** 이용약관·개인정보 수집 동의 시각 (가입 화면에서 체크한 때, 소셜은 버튼을 누른 때) */
  agreedAt?: string | null;
  /** 알림(이메일·SMS) 수신 — 선택 동의. 없으면 알림을 켜지 않는다 */
  marketingAgreedAt?: string | null;
}): Promise<MemberRow> {
  const notify = !!input.marketingAgreedAt;
  const { data, error } = await db()
    .from("members")
    .insert({
      email: input.email || null,
      name: input.name,
      phone: input.phone ?? null,
      password_hash: input.passwordHash ?? null,
      social_provider: input.socialProvider ?? "email",
      social_id: input.socialId ?? null,
      email_notify: notify,
      sms_notify: notify && !!input.phone,
      active: true,
      agreed_at: input.agreedAt ?? null,
      marketing_agreed_at: input.marketingAgreedAt ?? null,
    })
    .select()
    .single();
  if (error) throw new Error(`회원 생성 실패: ${error.message}`);
  return data as MemberRow;
}

export async function findMemberById(memberId: string): Promise<MemberRow | null> {
  const { data, error } = await db()
    .from("members")
    .select("*")
    .eq("id", memberId)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`members id 조회 실패: ${error.message}`);
  return (data as MemberRow | null) ?? null;
}

/** 비밀번호 재설정 — 새 bcrypt 해시로 바꾼다. 해시가 바뀌면 지난 재설정 링크는 모두 무효가 된다 */
export async function setMemberPassword(memberId: string, passwordHash: string): Promise<void> {
  const { error } = await db()
    .from("members")
    .update({ password_hash: passwordHash })
    .eq("id", memberId);
  if (error) throw new Error(`비밀번호 변경 실패: ${error.message}`);
}

export async function touchMemberLogin(memberId: string): Promise<void> {
  await db()
    .from("members")
    .update({ last_login_at: new Date().toISOString().split("T")[0] })
    .eq("id", memberId);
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
    confidence: conf === "high" || conf === "medium" ? conf : "low",
    basis: row.elig_basis ?? undefined,
  };
}

/**
 * 프로필에 해당할 가능성이 있는 사업 후보를 가져온다.
 * 하드 필터는 SQL이, "왜 해당하는지"의 설명은 matchEligibility 가 만든다.
 */
export async function fetchEligibleCandidates(
  args: {
    incomeRatio: number | null;
    age: number | null;
    householdSize: number;
    region: string | null;
    conditions: ConditionKey[];
    limit?: number;
  }
): Promise<EligibleRow[]> {
  const { data, error } = await db().rpc("eligible_programs", {
    p_income_ratio: args.incomeRatio,
    p_age: args.age,
    p_household: args.householdSize,
    p_region: args.region,
    p_conditions: args.conditions,
    p_limit: args.limit ?? 60,
  });
  if (error) throw new Error(`eligible_programs RPC 실패: ${error.message}`);
  return (data ?? []) as EligibleRow[];
}

// ── 사용자 프로필 ──────────────────────────────────────────

export interface ProfileRow {
  member_id: string;
  household_size: number | null;
  birth_year: number | null;
  monthly_income: number | null;
  region: string | null;
  district: string | null;
  conditions: string[] | null;
  /** 민감정보(건강 관련 조건) 별도 동의 시각 — NULL 이면 해당 조건 미저장 */
  sensitive_consent_at?: string | null;
  updated_at?: string;
}

/** 출생연도 → 만 나이 */
export function ageFromBirthYear(birthYear: number | null): number | null {
  if (!birthYear) return null;
  const age = new Date().getFullYear() - birthYear;
  return age >= 0 && age <= 120 ? age : null;
}

export function toProfile(row: ProfileRow | null): Profile | null {
  if (!row) return null;
  return {
    householdSize: row.household_size ?? 1,
    age: ageFromBirthYear(row.birth_year),
    monthlyIncome: row.monthly_income,
    region: row.region,
    conditions: (row.conditions ?? []) as ConditionKey[],
  };
}

export async function getProfile(memberId: string): Promise<ProfileRow | null> {
  const { data, error } = await db()
    .from("user_profiles")
    .select("*")
    .eq("member_id", memberId)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`프로필 조회 실패: ${error.message}`);
  return (data as ProfileRow | null) ?? null;
}

export async function upsertProfile(
  memberId: string,
  input: {
    householdSize: number;
    birthYear: number | null;
    monthlyIncome: number | null;
    region: string | null;
    district: string | null;
    conditions: string[];
    sensitiveConsentAt: string | null;
  }
): Promise<void> {
  const { error } = await db()
    .from("user_profiles")
    .upsert({
      member_id: memberId,
      household_size: input.householdSize,
      birth_year: input.birthYear,
      monthly_income: input.monthlyIncome,
      region: input.region,
      district: input.district,
      conditions: input.conditions,
      sensitive_consent_at: input.sensitiveConsentAt,
      updated_at: new Date().toISOString(),
    });
  if (error) throw new Error(`프로필 저장 실패: ${error.message}`);
}

/**
 * 회원 탈퇴 — 회원과 딸린 개인 데이터를 모두 지운다.
 * user_profiles·bookmarks·notification_log·push_subscriptions·chat_usage 는 ON DELETE CASCADE.
 * alert_settings 는 CASCADE 가 없어(옛 테이블) 먼저 지운다.
 */
export async function deleteMember(memberId: string): Promise<void> {
  const { error: alertErr } = await db().from("alert_settings").delete().eq("member_id", memberId);
  if (alertErr) throw new Error(`alert_settings 삭제 실패: ${alertErr.message}`);
  const { error } = await db().from("members").delete().eq("id", memberId);
  if (error) throw new Error(`members 삭제 실패: ${error.message}`);
}

/**
 * 시·군·구 허브 — 그 시군구 전용 사업(local)과 시도 전체 사업(sidoWide)을 마감 순으로.
 * 마감이 지난 사업은 뺀다.
 */
export async function listProgramsBySigungu(
  sido: string,
  sigungu: string
): Promise<{ local: ProgramRecord[]; sidoWide: ProgramRecord[] }> {
  const regions = sidoAliases(sido);
  const { data, error } = await publicDb()
    .from("programs")
    .select(HUB_COLUMNS)
    .in("region", regions)
    .in("status", VISIBLE_STATUS)
    .order("application_end", { ascending: true, nullsFirst: false })
    .limit(2000);
  if (error) throw new Error(`시군구 programs 조회 실패: ${error.message}`);
  const open = byDeadline((data ?? []) as unknown as HubRow[]).filter((r) => {
    const end = deadlineEnd(r.application_end, r.deadline);
    return !end || daysUntil(end) >= 0;
  });
  return {
    local: open.filter((r) => districtMatches(r.district, sigungu)).map(toProgramRecord),
    sidoWide: open.filter((r) => isSidoWide(r.district)).map(toProgramRecord),
  };
}

/** 시군구 없이 시도 전체 대상 — 빈 값·null·"전체" (lib/regions.ts regionalScope 와 같은 뜻) */
function isSidoWide(district: string | null | undefined): boolean {
  const d = (district ?? "").trim();
  return !d || d === "전체";
}

/** DB district 가 이 시군구인가 — "고성"·"고성군"·"창원시 의창구"(앞부분 일치) 모두 */
function districtMatches(district: string | null | undefined, sigungu: string): boolean {
  const d = (district ?? "").trim();
  if (!d || d === "전체") return false;
  // 정확 일치 또는 "창원시 의창구"처럼 공백 뒤에 하위 구가 붙은 경우만 ("남구" 가 "남동구" 에 걸리지 않게)
  return districtAliases(sigungu).some((a) => d === a || d.startsWith(`${a} `));
}

/**
 * 시도별 시군구 전용 사업 수 — { 경남: { 의령군: 1, "": 3 } }. 표기("고성")는 목록 이름("고성군")으로 맞춘다.
 * 빈 키("")는 시군구 없이 시도 전체 대상인 사업 수.
 */
export async function countProgramsByDistrict(): Promise<Record<string, Record<string, number>>> {
  const { data, error } = await publicDb()
    .from("programs")
    .select("region,district,deadline,application_end")
    .in("status", VISIBLE_STATUS)
    .limit(5000);
  if (error) return {};
  const out: Record<string, Record<string, number>> = {};
  for (const r of (data ?? []) as { region: string | null; district: string | null; deadline: string | null; application_end: string | null }[]) {
    const end = deadlineEnd(r.application_end, r.deadline);
    if (end && daysUntil(end) < 0) continue; // 허브 페이지와 같이 마감 지난 사업은 세지 않는다
    const sido = r.region ? normalizeSido(r.region) : null;
    if (!sido || sido === "전국") continue;
    const name = isSidoWide(r.district) ? "" : sigunguListFor(sido).find((s) => districtMatches(r.district, s));
    if (name === undefined) continue;
    (out[sido] ??= {})[name] = (out[sido][name] ?? 0) + 1;
  }
  return out;
}

/** RSS·새 소식용 — 최근 등록 순 (name·summary·slug·created_at) */
export async function listRecentPrograms(limit = 30): Promise<(ProgramRecord & { createdAt: string | null })[]> {
  const { data, error } = await publicDb()
    .from("programs")
    .select(HUB_COLUMNS)
    .in("status", VISIBLE_STATUS)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`최근 programs 조회 실패: ${error.message}`);
  return ((data ?? []) as unknown as HubRow[]).map((r) => ({ ...toProgramRecord(r), createdAt: r.created_at ?? null }));
}

export type FreshKind = "new" | "refreshed";

/**
 * 새 소식 — '새 공고'(최근 days 일 안에 공고·접수가 시작된 사업)와 '새로 정리'(공고는 오래됐지만 사이트에 최근 올린 사업)를 나눈다.
 * 예전에는 사이트 등록일만 봐서 2025년 시작 사업·상시 제도가 '이번 주 새 지원' 으로 보였다.
 */
export async function listLatestAndClosing(days = 7): Promise<{
  fresh: (ProgramRecord & { kind: FreshKind })[];
  closing: (ProgramRecord & { dday: number })[];
}> {
  const { data, error } = await publicDb()
    .from("programs")
    .select(HUB_COLUMNS)
    .in("status", VISIBLE_STATUS)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) throw new Error(`새 소식 programs 조회 실패: ${error.message}`);
  const rows = (data ?? []) as unknown as HubRow[];
  const cutoff = Date.now() - days * 864e5;
  const recentDate = (v?: string | null) => !!v && /^\d{4}-\d{2}-\d{2}/.test(v) && Date.parse(v.slice(0, 10)) >= cutoff;
  const isNew = (r: HubRow) => recentDate(r.application_start) || recentDate(r.registered_at);
  const fresh = rows
    .filter((r) => r.created_at && Date.parse(r.created_at) >= cutoff)
    .map((r) => ({ ...toProgramRecord(r), kind: (isNew(r) ? "new" : "refreshed") as FreshKind }))
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "new" ? -1 : 1))
    .slice(0, 30);
  const closing = byDeadline(rows)
    .map((r) => {
      const end = deadlineEnd(r.application_end, r.deadline);
      return { r, dday: end ? daysUntil(end) : null };
    })
    .filter((x): x is { r: HubRow; dday: number } => x.dday !== null && x.dday >= 0 && x.dday <= days)
    .slice(0, 30)
    .map(({ r, dday }) => ({ ...toProgramRecord(r), dday }));
  return { fresh, closing };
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
  programs: { visible: number; refined: number; withGuide: number; closingSoon: number; byCategory: Record<string, number> };
  staging: { bySourceStage: Record<string, Record<string, number>>; total: number };
  sync: { source: string; last_success: string | null; last_error: string | null }[];
  members: { total: number; withProfile: number; emailNotify: number };
  rules: { version: string; created_at: string } | null;
  recentChanges: { program_id: string; name: string | null; field: string; changed_at: string }[];
}

export async function getAdminOverview(): Promise<AdminOverview> {
  const d = db();
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const weekLater = new Date(Date.now() + 9 * 3600e3 + 7 * 864e5).toISOString().slice(0, 10);
  const [programs, staging, sync, members, profiles, notify, rules, changes] = await Promise.all([
    d.from("programs").select("category,summary,guide,application_end,deadline").in("status", VISIBLE_STATUS).limit(5000),
    d.from("program_staging").select("source,stage").limit(20000),
    d.from("sync_state").select("source,last_success,last_error"),
    d.from("members").select("id", { count: "exact", head: true }),
    d.from("user_profiles").select("member_id", { count: "exact", head: true }),
    d.from("members").select("id", { count: "exact", head: true }).eq("email_notify", true),
    d.from("refine_rules").select("version,created_at").eq("is_current", true).maybeSingle(),
    d.from("program_changes").select("program_id,field,changed_at,programs(name)").order("changed_at", { ascending: false }).limit(8),
  ]);
  const rows = (programs.data ?? []) as { category: string | null; summary: string | null; guide: unknown; application_end: string | null; deadline: string | null }[];
  const byCategory: Record<string, number> = {};
  let closingSoon = 0;
  for (const r of rows) {
    byCategory[r.category ?? "기타복지"] = (byCategory[r.category ?? "기타복지"] ?? 0) + 1;
    const end = deadlineEnd(r.application_end, r.deadline);
    if (end && end >= today && end <= weekLater) closingSoon += 1;
  }
  const bySourceStage: Record<string, Record<string, number>> = {};
  for (const s of (staging.data ?? []) as { source: string; stage: string }[]) {
    (bySourceStage[s.source] ??= {})[s.stage] = (bySourceStage[s.source][s.stage] ?? 0) + 1;
  }
  type ChangeRow = { program_id: string; field: string; changed_at: string; programs: { name: string | null } | { name: string | null }[] | null };
  return {
    programs: { visible: rows.length, refined: rows.filter((r) => r.summary).length, withGuide: rows.filter((r) => r.guide).length, closingSoon, byCategory },
    staging: { bySourceStage, total: (staging.data ?? []).length },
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
