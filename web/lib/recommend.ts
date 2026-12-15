/**
 * "비슷한 공고" 추천 — 상세 페이지 하단과 마감된 글 안내에서 쓰는 **점수 규칙 한 곳**.
 *
 * 복지모아·비즈모아·교원모아·공공임대모아가 같은 규칙을 쓰도록 DB 와 무관한 순수 함수로 둔다
 * (사이트마다 lib/recommend.ts 한 파일이 같은 내용이다 — 한쪽을 고치면 나머지도 같이 고친다).
 *
 * 점수 (2026-12-03 사용자 승인 기준)
 *   ① 같은 지역(시·도/시군구) +3 — 전국 공통 공고는 +1
 *   ② 같은 분야(카테고리) +2
 *   ③ 제목·요약·태그·지원대상의 핵심 키워드가 겹칠 때마다 +2
 *   ④ 7일 안에 마감 +1
 *   동점이면 마감 임박 → 인기(조회수) → 최신 순으로 줄 세운다.
 *
 * 후보는 **지금 신청 가능한 것만** — 마감이 지난 글(status='expired' 이거나 신청 종료일이 지난 글)은 넣지 않는다.
 * 3건이 모자라면 마감 임박·인기 순으로 채워 빈칸이 생기지 않게 한다(rankRecommendations 의 limit 처리).
 * 다만 분야·시군구·낱말이 하나도 안 맞는 글은 채우지 않는다 — 무관한 글이 더 나쁘다(2026-12-15).
 *
 * 화면(서버·브라우저)과 테스트가 같이 쓰므로 외부 의존성 없이, lib/deadline.ts 만 쓴다.
 */
import { daysUntil, deadlineEnd } from "./deadline";

/** 점수 가중치 — 화면·테스트·문서가 같은 숫자를 본다 */
export const RECOMMEND_WEIGHTS = {
  /** 같은 시·도 / 시군구 */
  region: 3,
  /** 전국 공통 공고 */
  nationwide: 1,
  /** 같은 분야(카테고리) */
  category: 2,
  /** 핵심 키워드 하나가 겹칠 때마다 */
  keyword: 2,
  /** 7일 안 마감 */
  closingSoon: 1,
} as const;

/** 추천에 최소한 보여 줄 건수 — 모자라면 다른 공고로 채운다 */
export const RECOMMEND_MIN = 3;

/**
 * '비슷한 공고'의 최소 조건 — **분야·시군구·핵심 낱말 중 하나**가 맞아야 한다.
 *
 * 2026-12-15 점검: 점수 0 인 후보까지 남겨 두고 limit 까지 잘라 내서, 4건을 다 채우려고
 * 조회수만 높은 무관한 글(전북 한부모 월동비·청양군 관외 대학생)이 카드로 나갔다.
 * 점수 합계로 거르면 **시·도만 같은 글(+3)이 낱말 하나 겹친 글(+2)보다 위**가 되어 걸러지지 않는다.
 * 그래서 합계 대신 맞은 항목으로 본다 — 시·도만 같은 것은 '같은 지역' 칸의 몫이고, 이 칸은 '비슷한 공고'다.
 * 전국 글은 분야가 같으면 여기에 든다(2026-12-15 지시: 전국 글도 동일 분야·대상 후보에 포함).
 */
export function isRelatedCandidate(seed: RecommendSeed, candidate: RecommendCandidate): boolean {
  const seedCategory = (seed.category ?? "").trim();
  if (seedCategory && seedCategory === (candidate.category ?? "").trim()) return true;

  const seedDistrict = (seed.district ?? "").trim();
  const candDistrict = (candidate.district ?? "").trim();
  if (seedDistrict && seedDistrict !== "전체" && candDistrict && sameDistrict(candDistrict, seedDistrict)) return true;

  const seedKeywords = new Set(seed.keywords ?? []);
  if (seedKeywords.size) {
    for (const word of candidateKeywords(candidate)) if (seedKeywords.has(word)) return true;
  }
  return false;
}

/** 시군구 이름 비교 — "창원시 의창구"는 "창원시"와, "고성군"은 "고성"과 같은 곳이다 */
function sameDistrict(a: string, b: string): boolean {
  const norm = (v: string) => v.replace(/\s+/g, " ").trim();
  const x = norm(a);
  const y = norm(b);
  if (x === y) return true;
  const strip = (v: string) => v.replace(/(시|군|구)$/, "");
  return !!strip(x) && (strip(x) === strip(y) || x.startsWith(`${y} `) || y.startsWith(`${x} `));
}

/** 마감 임박으로 세는 날 수 */
export const CLOSING_SOON_DAYS = 7;

export interface RecommendSeed {
  category?: string | null;
  /** 시·도 (예: "서울") */
  region?: string | null;
  /** 시군구 (예: "관악구") */
  district?: string | null;
  /** 제목·요약·태그에서 뽑은 핵심 키워드 — lib/recommend.keywordsOf 로 만든다 */
  keywords?: string[];
  /** 이미 보여 준 글(현재 글·같은 지역 목록) — 후보에서 뺀다 */
  excludeSlugs?: string[];
}

export interface RecommendCandidate {
  slug?: string | null;
  category?: string | null;
  region?: string | null;
  district?: string | null;
  /** 신청 종료일(YYYY-MM-DD) */
  applicationEnd?: string | null;
  /** 마감 문구 — 종료일이 비어 있을 때 날짜를 읽는다 */
  deadlineText?: string | null;
  /** 원문 조회수 — 없는 출처는 null */
  views?: number | null;
  /** 최신순 동점 처리용 */
  createdAt?: string | null;
  /** 키워드 비교에 쓰는 제목·요약·태그 */
  name?: string | null;
  summary?: string | null;
  tags?: string[] | null;
  /**
   * 지원 대상 문장 — "취약계층", "만 19~34세 청년" 같은 대상 낱말도 관련도에 넣는다.
   * 2026-12-15 점검: 제목·요약이 짧은 공고(동작구 보일러 등)는 대상만 같은 글을 못 찾아
   * 무관한 인기순 글이 채워졌다.
   */
  target?: string | null;
}

/** 키워드로 세지 않는 흔한 낱말 */
const STOPWORDS = new Set([
  "지원", "지원사업", "사업", "신청", "공고", "안내", "모집", "대상", "기간", "방법",
  "경우", "관련", "운영", "실시", "제공", "확인", "문의", "접수", "선정", "결과",
  "안내문", "붙임", "첨부", "자료", "내용", "신청서", "제출", "대해", "위한", "따라",
]);

/**
 * 제목·요약·태그에서 핵심 키워드 — 2글자 이상, 숫자만 있는 토큰과 흔한 낱말은 뺀다.
 * 같은 낱말은 한 번만, 앞에서부터 최대 `max` 개.
 */
export function keywordsOf(...texts: (string | null | undefined | string[])[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const text of texts) {
    const parts = Array.isArray(text) ? text : [text ?? ""];
    for (const part of parts) {
      for (const raw of String(part ?? "").split(/[^0-9A-Za-z가-힣]+/)) {
        const word = raw.trim().toLowerCase();
        // 숫자로 시작하는 토큰(2026년·1인…)은 해마다·건마다 바뀌어 키워드로 쓰기 어렵다
        if (word.length < 2 || /^\d/.test(word) || STOPWORDS.has(word)) continue;
        if (seen.has(word)) continue;
        seen.add(word);
        out.push(word);
      }
    }
  }
  return out;
}


/** 글 자신의 값 — `?slug=` 만 온 호출에서 추천 기준을 채우는 데 쓴다 */
export interface SeedSource {
  category?: string | null;
  region?: string | null;
  district?: string | null;
  name?: string | null;
  summary?: string | null;
  /** 지원 대상 — 제목·요약이 짧은 글(지자체 소액 지원)에서 유일한 단서일 때가 있다 */
  target?: string | null;
}

/**
 * 추천 기준을 정한다 — 넘어온 값이 없으면 **글 자신의 분야·지역·제목**으로 채운다.
 *
 * 2026-12-14 점검: `/api/post/related?slug=…` 만 부르면 기준이 전부 비어 점수식이 아무 차이도
 * 못 만들어, 인기순 4건(벤처확인…)이 늘 같은 카드로 나왔다. 에이전트가 llms.txt 예시를 그대로
 * 부르는 경우가 정확히 이 모양이라, 글에서 읽은 값으로 기준을 세운다.
 * 그래도 기준이 하나도 없으면 `null` — 무관한 글을 채우느니 빈 목록이 낫다.
 */
export function seedFrom(
  params: { category?: string | null; region?: string | null; district?: string | null; keywords?: string[] },
  source?: SeedSource | null,
): RecommendSeed | null {
  const clean = (v: string | null | undefined) => (v ?? "").trim() || null;
  const category = clean(params.category) ?? clean(source?.category);
  const region = clean(params.region) ?? clean(source?.region);
  const district = clean(params.district) ?? clean(source?.district);
  const keywords = (params.keywords ?? []).filter(Boolean);
  const filled = keywords.length
    ? keywords
    : source
      ? keywordsOf(source.name, source.summary, source.target).slice(0, 12)
      : [];
  if (!category && !region && !district && !filled.length) return null;
  return { category, region, district, keywords: filled };
}

/** 전국 공통(지역 없음·"전국")인가 */
export function isNationwide(region?: string | null): boolean {
  const r = (region ?? "").trim();
  return !r || r === "전국";
}

/** 신청 종료일 — 없으면 null(상시·기간 미상) */
export function candidateEnd(c: RecommendCandidate): string | null {
  return deadlineEnd(c.applicationEnd ?? null, c.deadlineText ?? null);
}

/** 마감이 지났는가 — 종료일을 못 읽으면(상시) 지나지 않은 것으로 본다 */
export function isCandidateClosed(c: RecommendCandidate, now: Date = new Date()): boolean {
  const end = candidateEnd(c);
  return end !== null && daysUntil(end, now) < 0;
}

/**
 * 한 후보의 점수. 규칙은 위 주석의 ①~④ 그대로다.
 *  - 지역: 후보가 전국이면 +1, 시·도가 같으면 +3 (시군구까지 같아도 +3 — 시·도 일치에 준해 센다)
 *  - 분야: 양쪽 분야가 있고 같으면 +2
 *  - 키워드: 겹치는 키워드마다 +2 (후보 키워드는 이름·요약·태그에서 뽑는다)
 *  - 마감 임박: 7일 이내(오늘 포함) +1
 */
export function recommendScore(
  seed: RecommendSeed,
  candidate: RecommendCandidate,
  now: Date = new Date(),
): number {
  let score = 0;

  const seedRegion = (seed.region ?? "").trim();
  const candRegion = (candidate.region ?? "").trim();
  if (isNationwide(candRegion)) {
    score += RECOMMEND_WEIGHTS.nationwide;
  } else if (seedRegion && seedRegion !== "전국" && seedRegion === candRegion) {
    score += RECOMMEND_WEIGHTS.region;
  }

  if (seed.category && candidate.category && seed.category === candidate.category) {
    score += RECOMMEND_WEIGHTS.category;
  }

  const seedKeywords = new Set(seed.keywords ?? []);
  if (seedKeywords.size) {
    const candKeywords = new Set(candidateKeywords(candidate));
    for (const word of seedKeywords) {
      if (candKeywords.has(word)) score += RECOMMEND_WEIGHTS.keyword;
    }
  }

  const end = candidateEnd(candidate);
  if (end) {
    const days = daysUntil(end, now);
    if (days >= 0 && days <= CLOSING_SOON_DAYS) score += RECOMMEND_WEIGHTS.closingSoon;
  }
  return score;
}

/**
 * 관련도만 — 지역·분야·키워드(대상 포함). 마감 임박 가산은 '관련도'가 아니므로 여기서 뺀다
 * (마감이 가깝다는 이유만으로 무관한 글이 추천되지 않게 — rankRecommendations 의 하한).
 */
export function relevanceScore(seed: RecommendSeed, candidate: RecommendCandidate): number {
  let score = 0;

  const seedRegion = (seed.region ?? "").trim();
  const candRegion = (candidate.region ?? "").trim();
  if (isNationwide(candRegion)) {
    score += RECOMMEND_WEIGHTS.nationwide;
  } else if (seedRegion && seedRegion !== "전국" && seedRegion === candRegion) {
    score += RECOMMEND_WEIGHTS.region;
  }

  if (seed.category && candidate.category && seed.category === candidate.category) {
    score += RECOMMEND_WEIGHTS.category;
  }

  const seedKeywords = new Set(seed.keywords ?? []);
  if (seedKeywords.size) {
    const candKeywords = new Set(candidateKeywords(candidate));
    for (const word of seedKeywords) {
      if (candKeywords.has(word)) score += RECOMMEND_WEIGHTS.keyword;
    }
  }
  return score;
}

/** 후보의 핵심 낱말 — 제목·요약·태그에 더해 지원 대상까지(2026-12-15) */
function candidateKeywords(candidate: RecommendCandidate): string[] {
  return keywordsOf(candidate.name, candidate.summary, candidate.tags ?? [], candidate.target);
}

/**
 * 후보를 점수로 줄 세워 `limit` 건 — 마감된 글·제외 글·관련도 하한 미만 글은 먼저 뺀다.
 * 동점: 마감 임박 → 인기(조회수) → 최신. 상시(종료일 없음)는 마감 있는 글 뒤로 간다.
 *
 * relatedOnly: 참이면 `isRelatedCandidate` 를 통과한 후보만 남긴다 — 모자라는 만큼은 **빈 칸으로 둔다**
 * (무관한 글로 채우지 않는다, 2026-12-15). 점수 순서는 예전과 같다.
 */
export function rankRecommendations<T extends RecommendCandidate>(
  candidates: T[],
  seed: RecommendSeed,
  limit = RECOMMEND_MIN,
  now: Date = new Date(),
  relatedOnly = false,
): T[] {
  const exclude = new Set((seed.excludeSlugs ?? []).filter(Boolean) as string[]);
  const scored = candidates
    .filter((c) => !!c.slug && !exclude.has(c.slug as string))
    .filter((c) => !isCandidateClosed(c, now))
    .filter((c) => !relatedOnly || isRelatedCandidate(seed, c))
    .map((candidate) => ({ candidate, score: recommendScore(seed, candidate, now) }));

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const da = daysLeft(a.candidate, now);
    const db = daysLeft(b.candidate, now);
    if (da !== db) return da - db; // 마감 임박 먼저, 상시(Infinity)는 뒤
    const va = a.candidate.views ?? 0;
    const vb = b.candidate.views ?? 0;
    if (vb !== va) return vb - va;
    return (b.candidate.createdAt ?? "").localeCompare(a.candidate.createdAt ?? "");
  });

  return scored.slice(0, Math.max(0, limit)).map((s) => s.candidate);
}

/** 남은 날 — 종료일이 없으면 Infinity(상시) */
function daysLeft(c: RecommendCandidate, now: Date): number {
  const end = candidateEnd(c);
  return end ? daysUntil(end, now) : Number.POSITIVE_INFINITY;
}
