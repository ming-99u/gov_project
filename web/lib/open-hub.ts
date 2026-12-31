/**
 * "지금 신청 가능한 지원" 모음(`/open`)의 묶음 계산 — DB 없이 도는 순수 함수.
 *
 * 홈은 검색·지역·분야로 흩어져 있고 `/latest`는 이번 주 새 소식만 보여 준다. 검색으로 들어온 사람이
 * "지금 뭘 신청할 수 있지"를 한 화면에서 훑고 여러 글을 눌러 나가게 하는 페이지가 `/open` 이다.
 * 화면은 배포 때 한 번 그리므로(revalidate=false) 이 계산도 그때 한 번만 한다.
 *
 * 묶음 (네 사이트 공통 구조)
 *   - 마감임박 : D-7 이내 — 가장 먼저 보여 준다
 *   - 시·도별 : 지역 허브 링크와 건수
 *   - 분야별   : 분야 페이지 링크와 건수
 *   - 대상별   : 제목·대상 문구에서 흔한 대상 낱말(청년·어르신·소상공인…)로 묶는다
 */
import { dDayLabel, daysUntil, deadlineEnd, kstToday } from "./deadline";
import { isMergedDuplicateSlug } from "./duplicates";
import { normalizeSido, SIDO_LIST } from "./regions";

/**
 * `/open`·홈 통계가 끝까지 읽는 최대 건수 — "무한정 읽지 않는다"는 안전장치다.
 *
 * 세는 곳(홈 히어로 '지원 N건'·분야 칩·지도 숫자)과 보여 주는 곳(`/open`)이 **같은 상한**을 써서
 * 두 화면의 숫자가 어긋나지 않게 한다(2026-12-04: 홈 368 vs /open 366).
 *
 * 2026-12-13: 600 → 5,000. 600 은 실제 건수가 상한을 넘는 날부터 화면을 조용히 잘라 냈다 —
 * 공개 글이 607건이 되면서 마감일이 없는(정렬상 맨 뒤로 가는) 상시 공고 7건이 아예 읽히지 않았고,
 * 읽힌 600건 중 화면 필터(마감 지난 글·대표 글에 합친 중복)에서 3건이 빠져 `/api/stats`·`/open`은
 * 597건, 사이트맵은 607건으로 갈렸다. 상한은 데이터가 이보다 작으면 아무 일도 하지 않아야 하므로
 * 실제 건수(수백)보다 넉넉히 둔다. db.ts 의 listOpenHubPrograms 는 이 상한에 닿기 전까지
 * 나눠 읽어(range) 끝까지 가져온다.
 */
export const OPEN_HUB_LIMIT = 5000;

export interface OpenHubItem {
  slug: string;
  name: string;
  category: string | null;
  region: string | null;
  district: string | null;
  /** 남은 날 — 상시(종료일 없음)는 null */
  days: number | null;
  /** 화면용 D-day 문구 */
  dday: string;
  summary: string | null;
  /** 마감일 종류 — 기간(마감일 있음) / 상시 / 연례(매년·정기 접수) / 확인 필요 */
  kind: DeadlineKind;
}

/**
 * 마감일 종류 — `/open` 이 "지금 신청 가능"을 한 덩어리로 보여 주지 않게 나눈다.
 * 2026-12-09 점검: 516건 중 491건이 상시로 묶여, 매년 3~4월에 접수하는 연례 사업까지 '상시'로 세어져
 * 사용자가 실제 신청 시기를 놓칠 수 있었다.
 */
export type DeadlineKind = "period" | "always" | "annual" | "unknown";

export interface CountItem {
  name: string;
  count: number;
}

export interface OpenHub {
  total: number;
  /** D-7 이내 */
  closingSoon: OpenHubItem[];
  /** 마감임박순 전체(상시는 뒤) */
  all: OpenHubItem[];
  /** 마감일이 있는 공고만 (마감임박순) — /open 이 먼저 보여 준다 */
  period: OpenHubItem[];
  /** 상시·수시·연중 — 언제든 신청 */
  alwaysItems: OpenHubItem[];
  /** 매년·정기 접수 — 공고 시기가 따로 있다 */
  annualItems: OpenHubItem[];
  /** 마감일도 상시 표시도 없어 기간을 확인해야 하는 공고 */
  unknownItems: OpenHubItem[];
  /** 오늘 마감·이번 달 마감 건수 */
  todayCount: number;
  /** 내일~D-7 — 오늘 마감을 뺀 숫자(묶음이 겹치지 않게, edu 와 같은 셈). 2026-12-31 */
  withinWeek: number;
  regions: CountItem[];
  categories: CountItem[];
  targets: CountItem[];
  /** 상시(수시·연중 포함) 건수 */
  always: number;
  /** 매년·정기 접수 건수 */
  annual: number;
  /** 마감일도 상시 표시도 없어 기간을 확인해야 하는 건수 */
  unknown: number;
  /** 최근 7일 안에 새로 올라온(공고·접수 시작) 지원 — 오래 남는 공고도 첫 화면에서 보이게 */
  fresh: OpenHubItem[];
  freshTotal: number;
  /** 오늘 새로 올라온 건수 */
  freshToday: number;
}

/** 대상 묶음 — 제목·지원대상 문구에 이 낱말이 있으면 그 묶음으로 센다 (한 글은 한 묶음에만) */
export const TARGET_BUCKETS: { name: string; words: string[] }[] = [
  { name: "청년", words: ["청년", "대학생", "취준", "미취업"] },
  { name: "어르신", words: ["어르신", "노인", "고령", "시니어"] },
  { name: "아동·청소년", words: ["아동", "청소년", "학생", "보호아동"] },
  { name: "여성·가족", words: ["여성", "임산부", "출산", "육아", "한부모", "가족"] },
  { name: "장애인", words: ["장애"] },
  { name: "소상공인·자영업", words: ["소상공인", "자영업", "소기업", "중소기업", "창업"] },
  { name: "농어업인", words: ["농업", "농가", "어업", "어가", "귀농"] },
  { name: "구직·재직", words: ["구직", "실업", "근로자", "재직", "일자리", "취업"] },
  { name: "주거·전세", words: ["주거", "전세", "월세", "임대", "주택"] },
];

export interface OpenHubRow {
  slug?: string | null;
  name: string;
  category?: string | null;
  region?: string | null;
  district?: string | null;
  deadline?: string | null;
  application_end?: string | null;
  application_start?: string | null;
  registered_at?: string | null;
  created_at?: string | null;
  summary?: string | null;
  target?: string | null;
}

/** 마감 표시도 다른 화면과 같은 함수를 쓴다 — 예전에는 여기만 D-N 을 그대로 써서
 *  /open 에 D-389·D-1167·D-7329 같은 숫자가 그대로 나왔다(2026-12-07). 4개월보다 먼 마감은
 *  "2027년 12월까지"처럼 끝나는 달로 적는다(lib/deadline.ts). */
function ddayLabel(days: number | null, end?: string | null): string {
  return dDayLabel(days, end);
}

/**
 * 지역 묶음 키 — DB 표기("제주도"·"서울특별시")를 URL 키("제주"·"서울")로 모은다.
 * 정규화되지 않는 값(오타·"수도권" 같은 표기)은 null — /region/<그 값> 은 404 이므로 링크를 만들지 않는다.
 * 예전에는 "제주 4"와 "제주도 4"가 나란히 뜨고 "제주도" 링크가 404 였다.
 */
export function regionKeyOf(raw?: string | null): string | null {
  const text = (raw ?? "").trim();
  if (!text || text === "전국") return "전국";
  return normalizeSido(text);
}

/** 제목·대상·요약에서 대상 묶음 하나를 고른다 (앞에 있는 묶음이 이긴다) */
export function targetBucketOf(row: OpenHubRow): string | null {
  const text = `${row.name} ${row.target ?? ""} ${row.summary ?? ""}`;
  for (const bucket of TARGET_BUCKETS) {
    if (bucket.words.some((word) => text.includes(word))) return bucket.name;
  }
  return null;
}

/** 최근 N일 새 소식 판정 — 사이트 등록일(created_at)·공고·접수 시작일(application_start)·출처 등록일(registered_at) 중
 *  하나라도 최근이면 새 소식으로 본다. 홈·`/latest`(lib/db.ts)와 `/open` 이 **같은 기준**을 써야
 *  "이번 주 새로 올라온 지원" 의 숫자가 화면마다 다르게 나오지 않는다(2026-12-11 점검: 홈 235 vs /open 11). */
export const FRESH_DAYS = 7;

/** 날짜 칸(YYYY-MM-DD…) → epoch ms. 못 읽으면 null */
function dayMs(v?: string | null): number | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}/.test(v)) return null;
  return Date.parse(v.slice(0, 10));
}

/** 새 소식으로 볼 근거가 된 시각(ms) — 최근이 아니면 null */
export function freshAtOf(row: OpenHubRow, cutoffMs: number): number | null {
  for (const v of [row.created_at, row.application_start, row.registered_at]) {
    const at = dayMs(v);
    if (at !== null && at >= cutoffMs) return at;
  }
  return null;
}

/** 최근 N일 경계(ms) */
export function freshCutoff(now: Date = new Date(), days = FRESH_DAYS): number {
  return now.getTime() - days * 864e5;
}

/** 마감일 문구에서 "상시·수시·예산 소진" 같은 계속 접수 표시 */
const ALWAYS_TEXT = /상시|수시|연중|언제든|예산\s*소진|상시\s*모집/;
/** 마감일 문구에서 "매년·분기·상하반기" 같은 정기 접수 표시 */
const ANNUAL_TEXT = /매년|매월|분기|상반기|하반기|상·하반기|연초|연말|학기|정기|연간|당해|신청\s*시기|별도\s*공고|공고\s*시|모집\s*기간/;
/** "3월/9월"·"매년 1~2월" 처럼 월만 적은 정기 접수 표시 */
const MONTH_ONLY = /\d{1,2}\s*월\s*[/·,~]\s*\d{1,2}\s*월/;

/**
 * 마감일 종류 — 마감일(종료일)이 있으면 기간, 없으면 문구로 상시·연례·확인 필요를 나눈다.
 * "상시" 와 "매년 3~4월" 은 뜻이 다르다 — 전자는 언제든 신청, 후자는 정해진 시기에만 받는다.
 * "상시(매월 1일부터 10일까지 신청)" 처럼 둘 다 있으면 상시로 본다(계속 열려 있다).
 */
export function deadlineKindOf(row: OpenHubRow, days: number | null): DeadlineKind {
  if (days !== null) return "period";
  const text = (row.deadline ?? "").trim();
  if (!text) return "unknown";
  if (ALWAYS_TEXT.test(text)) return "always";
  if (ANNUAL_TEXT.test(text) || MONTH_ONLY.test(text)) return "annual";
  return "unknown";
}

/** 여러 행 → 허브 묶음. 마감이 지난 글은 여기 들어오기 전에 이미 빠져 있어야 한다(이중 방어) */
export function buildOpenHub(rows: OpenHubRow[], now: Date = new Date()): OpenHub {
  const items: OpenHubItem[] = [];
  const regionCount = new Map<string, number>();
  const categoryCount = new Map<string, number>();
  const targetCount = new Map<string, number>();
  const freshItems: { item: OpenHubItem; at: number }[] = [];
  const cutoff = freshCutoff(now);
  const today = kstToday(now);
  let todayCount = 0;
  let always = 0;
  let annual = 0;
  let unknown = 0;
  let freshToday = 0;

  for (const row of rows) {
    const slug = row.slug;
    if (!slug) continue;
    // 대표 글에 합친 중복 글은 /open 에서도 내린다 (2026-12-10 점검)
    if (isMergedDuplicateSlug(slug)) continue;
    const end = deadlineEnd(row.application_end ?? null, row.deadline ?? null);
    const days = end ? daysUntil(end, now) : null;
    if (days !== null && days < 0) continue;
    const kind = deadlineKindOf(row, days);
    if (kind === "always") always += 1;
    else if (kind === "annual") annual += 1;
    else if (kind === "unknown") unknown += 1;
    if (days === 0) todayCount += 1;

    const item: OpenHubItem = {
      slug,
      name: row.name,
      category: row.category ?? null,
      region: row.region ?? null,
      district: row.district ?? null,
      days,
      // 마감일을 못 믿는 글(내년 말을 넘는 2038·2046년 등)은 "기간 확인"으로 — 카드·새 소식 줄이 같은 말을 하게
      dday: days !== null ? ddayLabel(days, end) : kind === "always" ? "상시" : kind === "annual" ? "정기 접수" : "기간 확인",
      summary: row.summary ?? null,
      kind,
    };
    items.push(item);

    // 지역은 URL 키로 모은다 — 같은 지역이 "제주"·"제주도" 두 칁으로 나뉘지 않게
    const region = regionKeyOf(row.region);
    if (region) regionCount.set(region, (regionCount.get(region) ?? 0) + 1);
    if (row.category) categoryCount.set(row.category, (categoryCount.get(row.category) ?? 0) + 1);
    const bucket = targetBucketOf(row);
    if (bucket) targetCount.set(bucket, (targetCount.get(bucket) ?? 0) + 1);

    // 새로 올라온 글 — 마감임박순 목록만 보여 주면 마감이 먼 새 공고가 첫 화면에 안 보인다.
    // 마감일(종료일)이 있는 글만 세던 때는 상시·기간 확인 글이 빠져 홈(235)과 /open(11) 의 숫자가 어긋났다(2026-12-11).
    const freshAt = freshAtOf(row, cutoff);
    if (freshAt !== null) {
      freshItems.push({ item, at: freshAt });
      if (row.created_at && kstToday(new Date(row.created_at)) === today) freshToday += 1;
    }
  }

  const closingSoon = items.filter((item) => item.days !== null && item.days <= 7);
  // 오늘 마감은 todayCount 로 따로 세므로 '7일 안 마감'은 내일부터 D-7 까지만 — 묶음이 겹치지 않는다 (2026-12-31)
  const withinWeek = items.filter((item) => item.days !== null && item.days >= 1 && item.days <= 7).length;
  // 기간이 정해진 공고는 마감임박순 — /open 이 "상시 491건" 뒤에 묻히지 않게 따로 보여 준다
  const period = items.filter((item) => item.kind === "period");
  const alwaysItems = items.filter((item) => item.kind === "always");
  const annualItems = items.filter((item) => item.kind === "annual");
  const unknownItems = items.filter((item) => item.kind === "unknown");
  const all = [...items].sort(
    (a, b) => (a.days ?? Number.POSITIVE_INFINITY) - (b.days ?? Number.POSITIVE_INFINITY) || a.name.localeCompare(b.name)
  );
  // 새 소식은 마감 가까운 것부터 — 오래 열려 있는 공고보다 이번 주에 시작한 것
  const fresh = [...freshItems]
    .sort((a, b) => b.at - a.at || (a.item.days ?? Number.POSITIVE_INFINITY) - (b.item.days ?? Number.POSITIVE_INFINITY))
    .map((f) => f.item);

  const sorted = (map: Map<string, number>): CountItem[] =>
    [...map.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  // 지역 칁은 많은 순이 아니라 지도 순서(전국 다음 서울·경기…)로 — 축이 눈에 익게
  const regions = [...regionCount.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => {
      const rank = (n: string) => (n === "전국" ? -1 : SIDO_LIST.indexOf(n));
      return rank(a.name) - rank(b.name);
    });

  return {
    total: items.length,
    closingSoon,
    all,
    period,
    alwaysItems,
    annualItems,
    unknownItems,
    todayCount,
    withinWeek,
    always,
    annual,
    unknown,
    fresh,
    freshTotal: fresh.length,
    freshToday,
    regions,
    categories: sorted(categoryCount),
    targets: TARGET_BUCKETS.map((b) => ({ name: b.name, count: targetCount.get(b.name) ?? 0 })).filter(
      (t) => t.count > 0
    ),
  };
}
