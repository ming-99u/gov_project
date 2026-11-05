/**
 * AI 채팅 — 지원사업 상담 (Claude Haiku 5.5 + 지원사업 검색 도구)
 * 서버 전용. ANTHROPIC_API_KEY 가 없으면 채팅은 "준비 중"으로 보인다.
 */
import Anthropic from "@anthropic-ai/sdk";
import { listPrograms } from "@/lib/db";
import { CATEGORIES } from "@/lib/constants";
import { VALID_REGIONS, normalizeSido } from "@/lib/regions";
import { SITE_URL, plainText } from "@/lib/site";

export const CHAT_MODEL = "claude-haiku-5-5";
/** 회원 1명이 하루에 할 수 있는 질문 수 */
export const CHAT_DAILY_LIMIT = 20;
/** 질문 1개 최대 글자 수 */
export const CHAT_MAX_QUESTION = 500;
/** 모델에 보내는 최근 메시지 수 (6번 주고받기) */
export const CHAT_MAX_HISTORY = 12;
/** 한 질문에서 검색 도구를 부를 수 있는 최대 횟수 */
export const CHAT_MAX_TOOL_ROUNDS = 3;

export function chatEnabled(): boolean {
  return !!process.env.ANTHROPIC_API_KEY;
}

/**
 * Anthropic 클라이언트 — 주소와 키를 명시해 고정한다.
 * SDK 는 기본적으로 ANTHROPIC_BASE_URL·ANTHROPIC_AUTH_TOKEN 환경변수를 따라가는데,
 * 개발 PC 에 다른 게이트웨이 설정(예: 회사 Claude 설정)이 있으면 키가 그쪽으로 전송된다.
 */
export function chatClient(): Anthropic {
  return new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, baseURL: "https://api.anthropic.com" });
}

/** 검색 횟수를 다 쓴 뒤 마지막 회차 직전에 덧붙이는 안내 (사용자에게는 보이지 않음) */
export const FINAL_ROUND_NOTE =
  "[안내] 검색은 여기까지만 할 수 있어요. 더 검색하지 말고 지금까지 찾은 결과만으로 답변을 마무리하세요. 결과가 없던 분야는 없다고 짧게 말하고, 검색어를 바꿔 다시 물어보라고 안내하세요.";

/** 스트림 안의 진행 상태 줄 — 화면은 이 구간을 본문 대신 "찾는 중" 표시로 보여주고 대화 기록에는 넣지 않는다 */
export const STATUS_MARK = "\u001e";
export const statusLine = (text: string) => `${STATUS_MARK}${text}${STATUS_MARK}`;

export function systemPrompt(today: string): string {
  return `당신은 "복지알리미"(${SITE_URL})의 정부지원사업 안내 도우미예요. 오늘은 ${today}이에요.

역할
- 사용자의 상황(지역, 나이, 가족, 소득, 관심 분야)을 듣고 받을 수 있을 만한 지원사업을 찾아 알려줘요.
- 지원사업은 반드시 search_programs 도구로 찾은 결과 안에서만 추천해요. 결과에 없는 사업, 금액, 조건, 기관명을 지어내지 마세요.
- 검색 결과가 없거나 맞는 게 없으면 솔직하게 "아직 모아둔 사업 중에는 딱 맞는 게 없어요"라고 말하고, 검색어나 지역을 바꿔 보자고 제안해요.
- 지역이나 나이처럼 꼭 필요한 정보가 없으면 검색 전에 한 가지만 짧게 물어봐요. 이미 알 수 있으면 묻지 말고 바로 찾아요.

답변 방식
- 친근한 해요체로, 짧고 쉽게 써요. 정부 용어는 풀어서 말해요.
- 추천은 2~5개. 각 항목은 "- [사업명](링크): 한 줄 설명 (지원 내용, 마감)" 형식으로 써요. 링크는 도구 결과의 url 을 그대로 써요 (/post/… 처럼 /로 시작하는 주소).
- 마지막에 한 줄로 "정확한 자격과 금액은 신청 전에 공고나 담당 기관에서 꼭 확인해 주세요."라고 덧붙여요.
- 표, 제목(#), 긴 서론은 쓰지 마세요.

하지 않는 것
- 지원사업과 상관없는 요청(코딩, 숙제, 잡담 등)은 정중히 거절하고 지원사업 질문으로 안내해요.
- 법률·의료·세무 판단을 단정하지 마세요. 개인정보(주민번호, 계좌 등)를 묻지 마세요.`;
}

export const SEARCH_TOOL: Anthropic.Tool = {
  name: "search_programs",
  description:
    "복지알리미 DB에서 정부지원사업을 찾는다. 사용자가 사는 시도와 관심 분야, 핵심 낱말로 검색한다. 지역을 주면 그 지역 사업과 전국 공통 사업을 함께 돌려준다. 결과가 적으면 검색어를 줄이거나 분야를 빼고 다시 찾는다.",
  strict: true,
  eager_input_streaming: true,
  input_schema: {
    type: "object",
    properties: {
      query: { type: "string", description: "핵심 낱말 1~3개 (예: '월세', '출산 축하금', '창업 자금'). 없으면 빈 문자열" },
      region: {
        type: "string",
        description: "시도 이름 (서울, 경기, 부산, 인천, 대구, 광주, 대전, 울산, 세종, 강원, 충북, 충남, 전북, 전남, 경북, 경남, 제주). 모르면 빈 문자열",
      },
      category: {
        type: "string",
        enum: ["", ...CATEGORIES],
        description: "분야. 기타복지는 생활·법률·의료·장애인 등. 모르면 빈 문자열",
      },
    },
    required: ["query", "region", "category"],
    additionalProperties: false,
  },
};

interface SearchInput {
  query: string;
  region: string;
  category: string;
}

/** 모델이 준 도구 입력 검증 — eager 스트리밍은 서버가 검증하지 않으므로 직접 확인 */
export function parseSearchInput(raw: unknown): SearchInput | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const s = (v: unknown) => (typeof v === "string" ? v.slice(0, 50) : null);
  const query = s(r.query), region = s(r.region), category = s(r.category);
  if (query === null || region === null || category === null) return null;
  return { query, region, category };
}

const cut = (s: string | null | undefined, n: number) => {
  const t = plainText(s);
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
};

export async function runSearch(input: SearchInput): Promise<string> {
  const sido = normalizeSido(input.region) || "";
  const region = sido && VALID_REGIONS.has(sido) ? sido : null;
  const cat = (CATEGORIES as readonly string[]).includes(input.category) ? input.category : null;

  const { records } = await listPrograms({
    includeCommon: true,
    cat,
    q: input.query,
    region,
    pageSize: 8,
  });

  const items = records.map((r) => {
    const f = r.fields;
    return {
      name: f.사업명,
      category: f.카테고리,
      where: [f.시도, f.시군구].filter((v) => v && v !== "전국").join(" ") || "전국",
      summary: cut(f.요약 || f.지원대상, 120),
      amount: cut(f.지원금액, 100),
      deadline: f.마감일 || "일정 확인 필요",
      // 상대 주소 — 운영·미리보기·로컬 어디서 열어도 그 사이트 안에서 열린다
      url: f.슬러그 ? `/post/${encodeURIComponent(f.슬러그)}` : f.공식URL || "/",
    };
  });
  return JSON.stringify({ count: items.length, items });
}
