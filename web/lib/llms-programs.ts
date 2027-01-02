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
/** 계산기 — llms.txt 줄 끝 `함께: [계산기]` 에 붙일 수 있는 것들 */
export interface LlmsTool {
  href: string;
  label: string;
}

const TOOL = {
  parentalLeave: { href: "/calculator/parental-leave", label: "육아휴직 급여 계산기" },
  jeonse: { href: "/calculator/jeonse-loan", label: "전세대출 한도·이자 계산기" },
  earnedIncome: { href: "/calculator/earned-income", label: "근로·자녀장려금 계산기" },
  basicPension: { href: "/calculator/basic-pension", label: "기초연금 모의계산기" },
  health: { href: "/calculator/health-insurance", label: "건강보험료 계산기" },
  unemployment: { href: "/calculator/unemployment", label: "실업급여 계산기" },
  apartment: { href: "/calculator/apartment", label: "청약 가점 계산기" },
  severance: { href: "/calculator/severance", label: "퇴직금 계산기" },
  salary: { href: "/calculator/salary", label: "연봉 실수령액 계산기" },
  weekly: { href: "/calculator/weekly-holiday-pay", label: "주휴수당·알바 월급 계산기" },
  yearEnd: { href: "/calculator/year-end-tax", label: "연말정산 환급 예상 계산기" },
} as const satisfies Record<string, LlmsTool>;

/**
 * 계산기 추천 규칙 (2027-01-02) — 분야(category) 1:1 매칭을 걷어내고 사업명·요약 키워드로 좁힌다.
 *
 * 2027-01-02 점검: 분야별로 계산기 하나를 무조건 붙였더니 오늘 신규 30건 중 15건이 엉뚱한 계산기로 갔다
 *   난방연료 바우처 → 전세대출, 아동치과·결식아동 급식·손자녀돌보미·학교밖청소년 수당 → 육아휴직 급여,
 *   소상공인 융자 → 근로·자녀장려금. 그래서 그 계산기가 맞는 제도·문맥을 글(사업명·요약)이 직접 말할 때만 붙이고,
 *   맞는 계산기가 없으면 `함께:` 링크를 아예 빼다.
 */
interface ToolRule {
  key: string;
  pattern: RegExp;
  /** 이 낱말이 있으면 규칙을 타지 않는다 (예: 사업주 대상 육아휴직 지원금) */
  exclude?: RegExp;
  tool: LlmsTool;
}

export const TOOL_RULES: ToolRule[] = [
  // 육아휴직 급여 — '육아휴직·출산휴가' 제도 자체를 말하는 글만. 어린이집·보육·돌봄 글에는 붙이지 않는다
  {
    key: "parental-leave",
    pattern: /육아\s*휴직|출산\s*휴가|배우자\s*출산|육아기\s*(?:근로|단축)/,
    exclude: /사업주|기업|법인|대체\s*인력\s*지원/,
    tool: TOOL.parentalLeave,
  },
  // 근로·자녀장려금 — 제도 이름 그대로
  { key: "earned-income", pattern: /근로\s*장려금|자녀\s*장려금|EITC/, tool: TOOL.earnedIncome },
  // 기초연금 — 농지연금은 기초연금이 아니다
  { key: "basic-pension", pattern: /기초\s*연금|노령\s*연금/, exclude: /농지\s*연금/, tool: TOOL.basicPension },
  // 실업급여 — '구직활동수당'·'취업지원금'은 실업급여가 아니다
  { key: "unemployment", pattern: /실업\s*급여|구직\s*급여/, tool: TOOL.unemployment },
  // 전세대출 한도·이자 — 전세·보증금 + 대출·이자 문맥. 월세 지원·이사비 글에는 붙이지 않는다
  {
    key: "jeonse-loan",
    pattern: /(?:전세|버팀목|임차\s*보증금)[^.\n]{0,15}(?:대출|이자)|전세\s*자금\s*대출/,
    exclude: /월세\s*(?:지원|보조)/,
    tool: TOOL.jeonse,
  },
  // 건강보험료 — 보험료를 계산·부과·전환하는 글만. 보험료를 '지원'하는 글에는 붙이지 않는다
  {
    key: "health-insurance",
    pattern: /건강\s*보험료[^.\n]{0,10}(?:계산|산정|부과|전환|가입)|지역\s*가입\s*전환|임의\s*계속\s*가입|4대\s*보험료/,
    exclude: /지원|감면|경감|보조/,
    tool: TOOL.health,
  },
  // 청약 가점
  { key: "apartment", pattern: /주택\s*청약|청약\s*(?:가점|저축|통장|1순위|2순위)|분양\s*가점/, tool: TOOL.apartment },
  // 퇴직금
  { key: "severance", pattern: /퇴직금|퇴직\s*급여/, exclude: /퇴직금\s*담보|퇴직\s*급여\s*채권/, tool: TOOL.severance },
  // 연봉 실수령액·주휴수당·연말정산 — 제도 이름을 그대로 말하는 글만
  { key: "salary", pattern: /연봉\s*(?:실수령액|계산)|실수령액/, tool: TOOL.salary },
  { key: "weekly-holiday-pay", pattern: /주휴\s*수당|알바\s*월급|아르바이트\s*월급/, tool: TOOL.weekly },
  { key: "year-end-tax", pattern: /연말\s*정산/, tool: TOOL.yearEnd },
];

/** 글(사업명·요약)에 맞는 계산기 — 없으면 null(링크를 붙이지 않는다) */
export function toolForProgram(p: Pick<LlmsProgram, "name" | "summary">): LlmsTool | null {
  const text = [p.name, plainText(p.summary ?? "")].filter(Boolean).join(" ");
  for (const rule of TOOL_RULES) {
    if (rule.pattern.test(text) && !(rule.exclude && rule.exclude.test(text))) return rule.tool;
  }
  return null;
}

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
  const tool = toolForProgram(p);
  const toolLine = tool ? ` · 함께: [${tool.label}](${siteUrl}${tool.href})` : "";
  return `- [${name}](${siteUrl}/post/${encodeURIComponent(p.slug)}): ${when} · 지원 ${amount} · ${where} · ${desc}${status}${toolLine}`;
}
