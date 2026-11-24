/**
 * 회원 게시판 규칙 — **화면에 무엇을 보여 줄지**를 정하는 순수 함수만 모은 곳.
 *
 * 왜 따로 두나: "비로그인은 최신 2건만 전문, 나머지는 잠금" 이라는 규칙이 상세 페이지(서버 렌더)와
 * API(클라이언트 재조회) 두 곳에서 똑같이 지켜져야 한다. 한 곳에서만 정하고 양쪽이 같은 함수를 부른다.
 * 잠근 글은 **본문을 아예 내보내지 않는다** — 화면에서만 흐리게 가리면 소스·API 로 그대로 새기 때문이다.
 *
 * 이 파일은 import 가 없다(tests/community-rules.test.cjs 가 그대로 실행한다).
 */

/** 비로그인 방문자에게 전문을 보여 주는 글 수 — 지원사업 상세의 "맛보기 2건" */
export const PREVIEW_LIMIT = 2;

export type CommunityCategory = "review" | "question" | "suggestion";

export const COMMUNITY_CATEGORIES: { value: CommunityCategory; label: string; short: string; hint: string }[] = [
  { value: "review", label: "후기·꿀팁", short: "후기", hint: "직접 신청해 본 결과·소요기간·막혔던 점" },
  { value: "question", label: "질문", short: "질문", hint: "자격·서류·절차가 헷갈릴 때" },
  { value: "suggestion", label: "건의·제보", short: "건의", hint: "잘못된 정보 제보, 사이트에 바라는 점" },
];

export const CATEGORY_LABEL: Record<CommunityCategory, string> = {
  review: "후기·꿀팁",
  question: "질문",
  suggestion: "건의·제보",
};

/** 후기 결과 선택지 — 자유 입력도 받는다(tip_outcome). 화면에서 빠른 선택으로 보여 준다 */
export const OUTCOME_CHOICES = ["승인", "진행중", "보류", "탈락"] as const;

export const LIMITS = {
  title: 80,
  content: 5000,
  comment: 1000,
  tip: 120,
  /** 목록 미리보기 글자 수 상한 — 2줄이 아주 길어 목록이 무너지지 않게 */
  previewChars: 240,
};

export function isCategory(v: unknown): v is CommunityCategory {
  return v === "review" || v === "question" || v === "suggestion";
}

/** 본문 앞 N줄 — 빈 줄은 세지 않는다. 자른 경우 truncated=true (화면에서 "…" 과 잠금 안내) */
export function excerpt(content: string, lines = 2): { text: string; truncated: boolean } {
  const all = String(content ?? "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  let text = all.slice(0, lines).join("\n");
  let truncated = all.length > lines;
  if (text.length > LIMITS.previewChars) {
    text = `${text.slice(0, LIMITS.previewChars).trimEnd()}…`;
    truncated = true;
  }
  return { text, truncated };
}

/**
 * 작성자 표시 이름 — 실명을 그대로 내보내지 않는다.
 * "강민구" → "강○○", 이름이 없으면 "회원". 한 글자면 그대로.
 */
export function maskAuthor(name?: string | null): string {
  const n = String(name ?? "").trim();
  if (!n) return "회원";
  const first = Array.from(n)[0];
  const rest = Math.min(Math.max(Array.from(n).length - 1, 0), 2);
  return rest === 0 ? first : `${first}${"○".repeat(rest)}`;
}

/** 이 글을 고치고 지울 수 있는가 — 작성자 본인만 (운영자는 숨기기만 할 수 있다) */
export function canEdit(post: { member_id?: string | null; memberId?: string | null }, memberId?: string | null): boolean {
  const owner = post.member_id ?? post.memberId ?? null;
  return !!memberId && !!owner && owner === memberId;
}

/**
 * "그 테이블이 없다" 로 읽히는 PostgREST 오류인지 — 025 마이그레이션 전 DB 에서도 화면이 죽지 않게.
 * 42P01 = undefined_table, PGRST205 = 스키마 캐시에 없는 테이블, PGRST204 = 없는 칸.
 */
export function isMissingTable(error: { code?: string; message?: string; details?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  const msg = `${error.message ?? ""} ${error.details ?? ""}`;
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    code === "PGRST204" ||
    /(relation|table) .*does not exist/i.test(msg) ||
    /could not find the (table|relation)/i.test(msg) ||
    /column .* does not exist/i.test(msg)
  );
}

/**
 * "그 칸이 없다" 로 읽히는 PostgREST 오류인지 — 026 마이그레이션 전 DB(source_type 칸 없음)에서도 화면이 죽지 않게.
 * PGRST204 = 스키마 캐시에 없는 칸, 42703 = undefined_column. column 이름을 주면 그 칸인지까지 본다.
 */
export function isMissingColumn(
  error: { code?: string; message?: string; details?: string } | null | undefined,
  column?: string,
): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  const msg = `${error.message ?? ""} ${error.details ?? ""}`;
  const missing = code === "PGRST204" || code === "42703" || /column .* does not exist/i.test(msg) || /could not find the '.*' column/i.test(msg);
  if (!missing) return false;
  return column ? msg.includes(column) || code === "42703" || code === "PGRST204" : true;
}

/**
 * "보여 줄 글이 없는 구간" 인가 — offset 이 총 건수 이상이면 목록 조회는 빈 결과다.
 * Supabase(PostgREST)는 그런 range 요청을 PGRST103(416 Range Not Satisfiable) 오류로 돌려주므로,
 * 조회 전에 이 함수로 걸러 500 이 아니라 빈 목록(`더 보기` 끝)으로 끝낸다.
 */
export function isEmptyRange(offset: number, total: number | null | undefined): boolean {
  return Number.isFinite(offset) && offset > 0 && typeof total === "number" && Number.isFinite(total) && offset >= total;
}

/**
 * range 요청이 만족될 수 없어 생긴 오류인지 — PGRST103 / HTTP 416.
 * 경합(그사이 글이 지워짐)으로도 날 수 있어 조회 뒤에도 한 번 더 본다.
 */
export function isRangeNotSatisfiable(error: { code?: string; message?: string; details?: string } | null | undefined): boolean {
  if (!error) return false;
  if ((error.code ?? "") === "PGRST103") return true;
  const msg = `${error.message ?? ""} ${error.details ?? ""}`;
  return /range not satisfiable/i.test(msg) || /\b416\b/.test(msg);
}

/**
 * 목록 게이팅 — 앞에서 limit 개까지는 전문, 그 뒤는 **본문을 지우고 locked** 로 표시한다.
 * 로그인 회원에게는 전부 전문. 반환 항목의 content 는 잠근 글에서 빈 문자열이다(유출 방지).
 */
export function gateByIndex<T extends { content: string }>(
  rows: T[],
  loggedIn: boolean,
  limit = PREVIEW_LIMIT,
): { items: (Omit<T, "content"> & { content: string; locked: boolean })[]; lockedCount: number } {
  const items = rows.map((row, i) => {
    if (loggedIn || i < limit) return { ...row, locked: false };
    const { content: _hidden, ...rest } = row;
    void _hidden;
    return { ...rest, content: "", locked: true };
  });
  const lockedCount = loggedIn ? 0 : Math.max(0, rows.length - limit);
  return { items, lockedCount };
}

function text(v: unknown, max: number): string {
  return typeof v === "string" ? v.replace(/\r\n/g, "\n").trim().slice(0, max) : "";
}

export interface PostInput {
  category: CommunityCategory;
  title: string;
  content: string;
  tipOutcome: string | null;
  tipDuration: string | null;
  tipDocs: string | null;
}

export type Validated<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * 글 작성·수정 입력 검증 — 서버에서만 부른다(클라이언트 검증은 안내용).
 * 후기(review)가 아니면 tip_* 는 버린다 — 질문·건의에 결과 칸이 붙지 않게.
 */
export function validatePostInput(raw: unknown): Validated<PostInput> {
  const body = (raw ?? {}) as Record<string, unknown>;
  if (!isCategory(body.category)) return { ok: false, error: "글 종류를 골라 주세요" };
  const title = text(body.title, LIMITS.title + 1);
  if (title.length < 2) return { ok: false, error: "제목을 2자 이상 적어 주세요" };
  if (title.length > LIMITS.title) return { ok: false, error: `제목은 ${LIMITS.title}자까지 쓸 수 있어요` };
  const content = text(body.content, LIMITS.content + 1);
  if (content.length < 10) return { ok: false, error: "내용을 10자 이상 적어 주세요" };
  if (content.length > LIMITS.content) return { ok: false, error: `내용은 ${LIMITS.content}자까지 쓸 수 있어요` };
  const isReview = body.category === "review";
  const tip = (v: unknown) => {
    const s = text(v, LIMITS.tip);
    return s ? s : null;
  };
  return {
    ok: true,
    value: {
      category: body.category,
      title,
      content,
      tipOutcome: isReview ? tip(body.tipOutcome) : null,
      tipDuration: isReview ? tip(body.tipDuration) : null,
      tipDocs: isReview ? tip(body.tipDocs) : null,
    },
  };
}

/** 댓글·답글 입력 검증 */
export function validateCommentInput(raw: unknown): Validated<{ content: string; parentId: string | null }> {
  const body = (raw ?? {}) as Record<string, unknown>;
  const content = text(body.content, LIMITS.comment + 1);
  if (content.length < 2) return { ok: false, error: "댓글을 2자 이상 적어 주세요" };
  if (content.length > LIMITS.comment) return { ok: false, error: `댓글은 ${LIMITS.comment}자까지 쓸 수 있어요` };
  const parentId = typeof body.parentId === "string" && body.parentId ? body.parentId : null;
  return { ok: true, value: { content, parentId } };
}

/** 목록·상세에 쓰는 짧은 날짜 — "2026-11-24T…" → "2026.11.24" (시간대 변환 없이 날짜만) */
export function shortDate(iso?: string | null): string {
  const s = String(iso ?? "");
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10).replace(/-/g, ".") : "";
}

/** UUID 모양인지 — 주소(/community/[id])로 들어온 값을 DB 에 그대로 넘기지 않게 */
export function isUuid(v: unknown): v is string {
  return typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

/**
 * 게시판 주소의 "바로 쓰기" 의도 — `/community?write=1&program_id=…&name=…`.
 * 카드에서 넘어올 때 지원사업을 미리 골라 두려고 쓴다. program_id 가 UUID 가 아니면 버린다
 * (주소에 실린 값을 DB 로 그대로 넘기지 않는다).
 */
export interface WriteIntent {
  /** 작성 폼을 바로 열까 */
  write: boolean;
  /** 미리 골라 둘 지원사업 id (선택) */
  programId: string | null;
  /** 그 사업 이름 — 보여 주기용. id 가 없으면 쓰지 않는다 */
  programName: string | null;
}

export function parseWriteIntent(search: string): WriteIntent {
  const q = new URLSearchParams(String(search ?? "").replace(/^\?/, ""));
  const write = q.get("write") === "1" || q.get("write") === "true";
  const rawId = (q.get("program_id") ?? "").trim();
  const programId = isUuid(rawId) ? rawId : null;
  const name = (q.get("name") ?? "").trim().slice(0, 120);
  return { write, programId, programName: programId && name ? name : null };
}
