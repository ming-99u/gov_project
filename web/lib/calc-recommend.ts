/**
 * 상세 페이지 "신청 전에 같이 보면 좋아요" 에 둘 계산기 — **글 내용으로 먼저 고르고, 애매하면 복지 자격 진단만**.
 *
 * 2026-12-09 점검: 분야(카테고리)만 보고 정해서 청년통장 글에 실업급여·청약 가점이, 경기 착한기업 글에
 * 4대 보험료·퇴직금이 붙었다. 분야는 "청년"·"창업" 처럼 넓어서 제도 성격을 말해 주지 못한다.
 * 그래서 제목·요약·대상에서 제도 성격(자산형성·노후·의료·임신출산·보육·구직·채용·전세·청약·
 * 주거비·창업)을 먼저 읽고, 아무것도 분명하지 않으면 복지 자격 진단 하나만 붙인다.
 *
 * 2026-12-17 점검: 지원금액(amount) 문장까지 넣어 매칭해서, 금액 칸의 부수 낱말이 규칙을 이겼다
 *   · 외식업체 육성자금 융자 → 금액의 "임차보증금" → 전세대출
 *   · 가축(오리) 사육제한 보상금 → 대상의 "고병원성"(병원) → 건강보험료
 *   · 농어촌 취약지역 개조 → 대상의 "노후주택"(노후) → 기초연금
 * 그래서 매칭은 제목·요약·대상으로만 하고, 낱말이 다른 낱말 안에 들어간 경우(고병원성·노후주택)도 걸러 낸다.
 *
 * 2026-12-18 점검: 규칙의 **두 번째 계산기**가 자기 낱말 없이 따라붙어 오매칭됐다.
 *   · 부천시 교통약자 이동지원(대상에 "임산부")·함양군 산부인과·화성시 여성비전센터 수강료 감면 → 육아휴직 급여 계산기
 *   · 포천시 가사·간병 방문 지원("돌봄이 필요") → 육아휴직 급여 계산기
 *   · 충주시 자활사업·울산 남구 탈수급("자산형성") → 근로장려금 계산기
 * 그 계산기가 맞는 문맥(육아휴직·보육 / 근로장려금)이 글에 있을 때만 붙이게 했다(TOOL_NEED).
 * 조건을 못 채우면 계산기는 **복지 자격 진단 하나만** 남는다 — 화면은 그 카드로 "내 조건 확인"을 권한다.
 *
 * 2026-12-19 점검: TOOL_NEED 의 `양육` 한 낱말이 "12세 미만 자녀를 **양육**하고 있는 분" 같은 대상 문장에 걸려
 *   · 영암군 장애인가정 홈헬퍼서비스(임신·출산·가사 지원) → 육아휴직 급여 계산기
 * 가 붙었다. 육아휴직·출산휴가·육아기처럼 **휴직·급여 제도**를 말하는 낱말만 받도록 `양육` 을 뺐다.
 *
 * 2026-12-20 점검: 사업자·법인·단체가 대상인 공고에 **개인 자격** 계산기(육아휴직 급여·실업급여·
 * 건강보험료·기초연금)가 붙었다(오늘 신규 30건 중 5건).
 *   · 농번기 돌봄지원(법인·단체) → 육아휴직 급여, 일·생활 균형 인프라 구축비(사업주) → 육아휴직 급여
 *   · 산업·일자리전환 지원금(사업주) → 실업급여, 중소기업 장기근속 주택 우선공급(중소기업) → 건강보험료
 *   · 농지은행 교육지원("농지연금"·"노후설계") → 기초연금
 * 그래서 `eligRequires`(eligibility.requires)에 business·startup 이 있거나 지원대상 문구에 사업주·법인·단체·
 * 소상공인·기업·농가가 있으면 그 네 계산기를 빼고 복지 자격 진단(또는 남은 계산기)만 둔다.
 * 기초연금 규칙은 `농지연금`·`노후설계`를 기본연금 낱말로 보지 않는다.
 *
 * 2026-12-22 점검: 사업자 공고에 붙인 시설·자금 규칙(biz-facility·biz-finance)과 기본값(BUSINESS_FALLBACK)이
 *   자동차 구매보조금·농기자재 수출·동물용의약품·방호장치 글마다 연봉·주휴·퇴직금·연말정산을 붙였다.
 *   · 시설·자금 규칙은 고용·인건비 문맥(LABOR_CONTEXT)이 있을 때만 발동하고, 기본값은 뺐다(문맥이 없으면 카드 비움)
 *   · `미취업`의 `취업`이 실업급여 규칙에 걸리지 않게 `(?<!미)취업`, `학자금` 은 복지 자격 진단 하나만 붙인다
 *
 * 2026-12-23 점검: `전북 취약계층 에너지 홈닥터`(보일러 수리·배관청소)의 대상 문구에 "기초연금수급자"가
 *   있어 기초연금 모의계산기가 붙었다. 에너지·보일러·배관·홈닥터 같은 에너지 복지 문맥은 기초연금 규칙을 타지 않게 했다.
 *
 * 채용·구인 공고는 계산기가 맞지 않아 빈 목록을 준다 — 화면은 그때 계산기 카드를 그리지 않고
 * 상황 가이드로 이어 간다(2026-12-09 점검의 "채용→계산기 없이 비교 가이드").
 *
 * 화면(서버)과 테스트가 같이 쓰므로 외부 의존성 없는 순수 함수다.
 */

export interface CalcTool {
  href: string;
  label: string;
}

const TOOL = {
  welfare: { href: "/calculator/welfare", label: "복지 자격 진단" },
  earnedIncome: { href: "/calculator/earned-income", label: "근로장려금 계산기" },
  basicPension: { href: "/calculator/basic-pension", label: "기초연금 모의계산기" },
  health: { href: "/calculator/health-insurance", label: "건강보험료 계산기" },
  parentalLeave: { href: "/calculator/parental-leave", label: "육아휴직 급여 계산기" },
  unemployment: { href: "/calculator/unemployment", label: "실업급여 계산기" },
  apartment: { href: "/calculator/apartment", label: "청약 가점 계산기" },
  jeonse: { href: "/calculator/jeonse-loan", label: "전세대출 한도·이자 비교" },
  severance: { href: "/calculator/severance", label: "퇴직금 계산기" },
  // 2026-12-21: #183 신설 계산기 — 사업자·고용 문맥 추천에 연결한다
  salary: { href: "/calculator/salary", label: "연봉 실수령액 계산기" },
  weekly: { href: "/calculator/weekly-holiday-pay", label: "주휴수당·알바 월급 계산기" },
  yearend: { href: "/calculator/year-end-tax", label: "연말정산 환급 예상 계산기" },
} as const satisfies Record<string, CalcTool>;

/** 분야만 남았을 때의 기본값 — 이제는 쓰지 않는다(매칭이 없으면 복지 자격 진단 하나만). */
export const CATEGORY_TOOLS: Record<string, CalcTool[]> = {
  육아: [TOOL.parentalLeave, TOOL.welfare],
  출산: [TOOL.welfare, TOOL.health],
  청년: [TOOL.welfare],
  주거: [TOOL.welfare, TOOL.jeonse],
  창업: [TOOL.welfare],
  기타복지: [TOOL.welfare],
};

interface Rule {
  /** 이 규칙의 이름 — 테스트·보고에서 어느 규칙이 걸렸는지 보려고 둔다 */
  key: string;
  pattern: RegExp;
  /** 이 낱말이 글에 있으면 규칙에 걸리지 않는다 — 다른 제도의 이름과 겹칠 때 (2026-12-20: 농지연금) */
  exclude?: RegExp;
  /** 이 낱말이 글에 있어야만 규칙이 발동한다 — 고용·인건비 문맥 가드 (2026-12-22) */
  require?: RegExp;
  tools: CalcTool[];
}

/**
 * 제도 성격별 규칙 — **위에서부터 먼저 걸리는 것이 이긴다**.
 * 좁고 분명한 낱말(청약·전세·기초연금)을 넓은 낱말(주거·복지)보다 앞에 둔다.
 */
export const CALC_RULES: Rule[] = [
  // 근로장려금 — 제도 이름이 곧 계산기다 (2026-12-18: 자산형성 글에만 붙던 계산기를 제도 이름으로도 고른다)
  { key: "eitc", pattern: /근로장려금|자녀장려금|EITC/, tools: [TOOL.earnedIncome, TOOL.welfare] },
  // 자산형성 — 통장·적금·매칭. 청년통장에 실업급여·청약이 붙던 자리(2026-12-09)
  { key: "asset", pattern: /통장|적금|자산\s*형성|저축|목돈|매칭|도약계좌|희망저축/, tools: [TOOL.welfare, TOOL.earnedIncome] },
  // 노후 소득 — 기초연금·노령연금. "노후주택"(집수리)·"노후설계"(재무설계)처럼 집·설계를 말하는 노후는 아니다 (2026-12-17·20)
  // `농지연금`은 기초연금이 아니다 — 그 낱말이 든 글은 이 규칙을 타지 않는다 (2026-12-20 농지은행 교육지원)
  // 2026-12-23: 에너지·보일러·배관·홈닥터 문맥(전북 에너지 홈닥터)은 기초연금 규칙을 타지 않는다
  { key: "pension", pattern: /기초\s*연금|노령\s*연금|어르신\s*연금|노후(?!\s*(?:주택|건물|시설|주거|화|설계))/, exclude: /농지\s*연금|에너지|보일러|배관|홈닥터|단열|난방/, tools: [TOOL.basicPension, TOOL.welfare] },
  // 임신·출산 — **의료보다 먼지 본다**. 산후조리비 글이 요약에 "병원비·진료비"를 함께 적어
  // 의료 규칙에 먼저 걸리면 산모에게 건강보험료 계산기가 붙었다(2026-12-10 점검: 부산형 산후조리비).
  // 대상·지원내용(산후·산모·출생)이 의료 낱말보다 그 글의 성격을 잘 말해 준다.
  { key: "birth", pattern: /임신|출산|난임|산모|산후|태아|출생|신생아/, tools: [TOOL.welfare, TOOL.parentalLeave] },
  // 보험료 — 건강보험료를 **계산하는** 글이면 4대 보험료 계산기가 맞다(임의계속가입·지역가입 전환 등).
  // 2026-12-17 점검: 예전에는 '건강보험'·'병원'만 걸려도 이 규칙이었는데, 의료비를 **지원해 주는** 글에도
  // 보험료 계산기가 붙었다(광주 동구 아동치과주치의 → 건강보험료). 이제 계산기가 맞는 문맥만 받는다.
  // 2026-12-20: `4대\s*보험` 낱말만으로는 "4대보험 가입내역서" 같은 서류 문구에도 걸렸다(중소기업 장기근속 주택 우선공급) — `4대 보험료`로 좀했다.
  { key: "premium", pattern: /건강보험료|보험료\s*(?:부과|산정|감면|경감|납부)|건강보험\s*(?:가입|자격|임의계속|지역가입|직장가입)|4대\s*보험료/, tools: [TOOL.health, TOOL.welfare] },
  // 의료비 — 지원 대상이지 보험료 계산 대상이 아니다. 복지 자격 진단 하나만 붙인다 (2026-12-17)
  { key: "medical", pattern: /의료비|진료비|검진|병원(?!성)|본인부담|산정특례|치료비|치과|수술비|수술\s*지원/, tools: [TOOL.welfare] },
  // 학자금 대출이자 — 2026-12-22: "미취업 졸업생"의 `취업`이 구직 규칙에 걸려 실업급여 계산기가 붙었다(제주 학자금 대출이자).
  // 제도 이름(`학자금`)으로 먼저 걸어 복지 자격 진단 하나만 붙인다.
  { key: "student-finance", pattern: /학자금/, tools: [TOOL.welfare] },
  // 교육비 — 맞는 계산기가 없다. 육아 분야라도 육아휴직 급여 계산기를 붙이지 않는다(2026-12-10: 제천시 청소년 교육비)
  { key: "education", pattern: /교육비|학용품|교복|수학여행|방과후|학원비|교재비|참고서|교육활동비/, tools: [] },
  // 보육·돌봄 — 육아휴직 급여
  { key: "care", pattern: /육아휴직|보육|어린이집|양육|아이돌봄|돌봄/, tools: [TOOL.parentalLeave, TOOL.welfare] },
  // 퇴직 — 퇴직금과 실업급여를 같이
  { key: "retire", pattern: /퇴직|해고|권고사직|명예퇴직/, tools: [TOOL.severance, TOOL.unemployment] },
  // 채용·구인 공고 — 계산기보다 신청 순서가 맞다 (빈 목록)
  // 2026-12-21: `구인`이 `연구인력` 안에 들어 있어 연구인력 지원 글이 채용 공고로 읽혔다 — 날 그대로 둔다
  { key: "hiring", pattern: /채용|(?:^|[^가-힣])구인(?:[^가-힣]|$)|공개\s*모집|기간제|강사|실무사|선발\s*공고/, tools: [] },
  // 구직·취업 지원 — 실업급여. 고용유지(무급휴업) 지원금도 고용보험 급여라 여기에 붙인다 (2026-12-17)
  // 2026-12-22: `미취업`의 `취업`이 걸리지 않게 앞에 `미`가 붙은 경우를 뺀다.
  { key: "job", pattern: /실업|구직|(?<!미)취업|일자리|고용\s*지원|재취업|고용\s*유지/, tools: [TOOL.unemployment, TOOL.welfare] },
  // 청약·분양
  { key: "청약", pattern: /청약|분양|가점/, tools: [TOOL.apartment, TOOL.welfare] },
  // 전세·보증금 — 대출 한도
  { key: "jeonse", pattern: /전세|보증금|버팀목|전세자금/, tools: [TOOL.jeonse, TOOL.welfare] },
  // 주거비·집수리 — 지원 자격이 먼저. 전세대출 계산기는 전세·보증금 규칙에서만 붙인다 (2026-12-17)
  { key: "housing", pattern: /월세|임대료|주거비|집수리|주택|주거/, tools: [TOOL.welfare] },
  // 창업·사업화 — 지원금과 자격을 본다 (4대 보험료·퇴직금은 사업 지원금과 무관, 2026-12-09)
  { key: "startup", pattern: /창업|사업화|소상공인|자영업|점포|사업장|시설\s*지원|장비\s*지원|경영/, tools: [TOOL.welfare] },
];

export interface CalcSeed {
  title?: string | null;
  summary?: string | null;
  target?: string | null;
  amount?: string | null;
  category?: string | null;
  /** eligibility.requires — 'business'·'startup' 이면 사업자·법인 대상으로 본다 (2026-12-20) */
  eligRequires?: readonly string[] | null;
}

/** 지원대상 문구가 사업자·법인·단체를 말할 때 — 개인 자격 계산기를 붙이지 않는다 (2026-12-20) */
const BUSINESS_TARGET_TEXT = /사업주|법인|단체|소상공인|기업|농가/;
/** 사업주와 그 근로자처럼 개인도 함께 대상인 글 — 사업자 대상으로 단정하지 않는다 */
const INDIVIDUAL_TARGET_TEXT = /근로자|직원|구직자|청년|학생|주민/;
/** 사업주가 신청 주체인 글 — 근로자가 대상 문구에 나와도(예: "근로자를 고용한 사업주") 사업자 공고다 (2026-12-21) */
const EMPLOYER_TARGET_TEXT = /사업주/;
/** 사업주와 그 근로자 — 둘 다 대상이라 개인 계산기를 살린다 (예: 무급 고용유지조치 지원) */
const JOINT_TARGET_TEXT = /사업주[^.\n]{0,20}(?:와|과|및)\s*그?\s*(?:근로자|직원|노동자)/;

/** 사업자·법인·단체가 대상인 공고인가 — eligibility.requires(business·startup) 또는 지원대상 문구 */
export function isBusinessTarget(seed: CalcSeed): boolean {
  const target = seed.target ?? "";
  const req = seed.eligRequires ?? [];
  if (req.includes("business") || req.includes("startup")) return true;
  // "고용유지조치를 시행한 사업주와 그 근로자"처럼 개인도 대상이면 막지 않는다 — 2026-12-17 규칙의 고용유지자금
  if (JOINT_TARGET_TEXT.test(target)) return false;
  // "근로자를 고용한 사업주" — 신청 주체가 사업주면 근로자라는 낱말이 있어도 사업자 공고다 (2026-12-21: 산재예방시설 융자)
  if (EMPLOYER_TARGET_TEXT.test(target)) return true;
  if (INDIVIDUAL_TARGET_TEXT.test(target)) return false;
  return BUSINESS_TARGET_TEXT.test(target);
}

/**
 * 사업자·법인·단체 대상 글의 계산기 — 개인 자격 진단·개인 자격 계산기 대신 사업자·고용 문맥에 맞는 것을 고른다 (2026-12-21).
 *
 * 2026-12-20까지는 사업자 대상이면 개인 계산기를 빼고 남는 게 없으면 `복지 자격 진단`만 붙었다
 * (오늘 신규 30건 중 28건이 사업자 공고에 개인 자격 진단). 2026-12-21에는 #183 신설 계산기로 골랐다:
 *   · 산재·고용·근로자·인력 글 → 연봉 실수령액(4대 보험 포함) · 주휴수당 · 퇴직금
 *   · 인건비·임금·복리후생 글 → 연봉 실수령액 · 연말정산 · 주휴수당
 *   · 시설·장비·설비·사업장·생산 글 → 주휴수당 · 퇴직금 · 연봉 실수령액
 *   · 융자·보증·수출 글 → 연봉 실수령액 · 연말정산
 *
 * 2026-12-22 — 위 마지막 두 줄(시설·자금 일반 낱말)이 사업 지원 공고마다 연봉·주휴·퇴직금을 붙였다
 * (동작구 자동차 구매보조금·농기자재 수출·동물용의약품·방호장치). 그래서
 *   · 시설(`biz-facility`)·자금(`biz-finance`) 규칙은 **고용·인건비 문맥(LABOR_CONTEXT)이 있을 때만** 발동한다
 *   · 사업자 문맥 규칙이 없으면 기본값(`BUSINESS_FALLBACK`)을 붙이지 않고 계산기 카드를 비운다(허브만 남는다)
 */
const LABOR_CONTEXT = /인건비|임금|급여|근로|고용|직원|인력|채용|구인|일자리|산재|퇴직|연봉|월급|주휴|연말정산|복리\s*후생|상여|성과급|4대\s*보험/;

export const BUSINESS_RULES: Rule[] = [
  {
    key: "biz-employment",
    pattern: /산재|고용|근로(?:자|시간|계약|기간|조건|환경)?|직원|인력|채용|구인|일자리|대체\s*인력|직장\s*복귀|표준\s*사업장|유연\s*근무/,
    tools: [TOOL.salary, TOOL.weekly, TOOL.severance],
  },
  {
    key: "biz-payroll",
    pattern: /인건비|임금|복리\s*후생|기업\s*복지|상여|성과급|연봉|월급/,
    tools: [TOOL.salary, TOOL.yearend, TOOL.weekly],
  },
  {
    key: "biz-retire",
    pattern: /퇴직|해고|권고사직|명예퇴직/,
    tools: [TOOL.severance, TOOL.salary],
  },
  {
    key: "biz-facility",
    pattern: /시설|장비|설비|방지\s*시설|악취|현대화|사업장|점포|공장|생산|제조|유통/,
    require: LABOR_CONTEXT,
    tools: [TOOL.weekly, TOOL.severance, TOOL.salary],
  },
  {
    key: "biz-finance",
    pattern: /융자|보증|신용|자금|회사채|투자|대출|수출|해외/,
    require: LABOR_CONTEXT,
    tools: [TOOL.salary, TOOL.yearend],
  },
];

/**
 * 계산기마다 "이 계산기가 맞는 문맥" — 규칙이 골라도 이 낱말이 글에 없으면 붙이지 않는다 (2026-12-18).
 * 규칙 낱말 하나(임산부·돌봄·자산형성)로 교통지원·가사간병·자활사업 글에 육아휴직·근로장려금 계산기가 붙었다.
 * 여기 없는 계산기는 규칙이 고르면 그대로 붙는다(기초연금·청약·전세·실업급여처럼 규칙 낱말이 곧 제도 이름).
 */
export const TOOL_NEED: Record<string, RegExp> = {
  // 2026-12-19: `양육` 낱말을 뺐다 — "자녀를 양육"을 말하는 돌봄·홈헬퍼 글에 육아휴직 급여 계산기가 붙었다
  [TOOL.parentalLeave.href]: /육아휴직|출산휴가|배우자\s*출산|육아기|보육|어린이집|아이돌봄/,
  [TOOL.earnedIncome.href]: /근로장려금|자녀장려금|EITC/,
};

/** 규칙에 쓸 글 문장 — 제목·요약·지원대상 (지원금액은 넣지 않는다, 2026-12-17) */
function seedText(seed: CalcSeed): string {
  return [seed.title, seed.summary, seed.target].filter(Boolean).join(" ");
}

/** 걸린 규칙 이름 — 없으면 null(복지 자격 진단 하나만 붙인다) */
export function matchedRule(seed: CalcSeed): string | null {
  const text = seedText(seed);
  for (const rule of CALC_RULES) {
    if (rule.pattern.test(text) && !(rule.exclude && rule.exclude.test(text))) return rule.key;
  }
  return null;
}

/**
 * 이 글에 같이 보여 줄 계산기 (최대 limit). 규칙에 걸리면 그 규칙이 이기고,
 * 걸리지 않으면(애매하면) 복지 자격 진단 하나만 붙인다.
 * 같은 계산기는 한 번만 — 카드와 버튼에 같은 링크가 두 번 나오지 않게.
 */
export function recommendCalculators(seed: CalcSeed, limit = 2): CalcTool[] {
  const text = seedText(seed);
  const hit = CALC_RULES.find((rule) => rule.pattern.test(text) && !(rule.exclude && rule.exclude.test(text)));
  const business = isBusinessTarget(seed);
  let picked: CalcTool[];
  if (business) {
    // 사업자·법인·단체 — 개인 자격 진단·개인 자격 계산기 대신 사업자·고용 문맥 계산기 (2026-12-21).
    // 채용·교육 공고(규칙 tools 가 빈 목록)는 사업자여도 계산기를 붙이지 않는다.
    if (hit && hit.tools.length === 0) {
      picked = [];
    } else {
      const bizHit = BUSINESS_RULES.find(
        (rule) =>
          rule.pattern.test(text) &&
          !(rule.exclude && rule.exclude.test(text)) &&
          !(rule.require && !rule.require.test(text))
      );
      // 2026-12-22: 사업자 문맥 규칙이 없으면 계산기를 붙이지 않는다(예전에는 BUSINESS_FALLBACK 으로 연봉·주휴를 무조건 붙였다)
      picked = bizHit ? bizHit.tools : [];
    }
  } else {
    // 애매하면 복지 자격 진단 하나만 붙인다
    const ruleTools = hit ? hit.tools : [TOOL.welfare];
    // 규칙이 고른 계산기 중 "자기 문맥"이 없는 것은 뺀다 — 남는 게 없으면 복지 자격 진단 하나만
    const fitted = ruleTools.filter((tool) => {
      const need = TOOL_NEED[tool.href];
      return !need || need.test(text);
    });
    picked = fitted.length ? fitted : hit && ruleTools.length === 0 ? [] : [TOOL.welfare];
  }
  // 같은 계산기는 한 번만 — 카드와 버튼에 같은 링크가 두 번 나오지 않게.
  const seen = new Set<string>();
  const out: CalcTool[] = [];
  for (const tool of picked) {
    if (seen.has(tool.href)) continue;
    seen.add(tool.href);
    out.push(tool);
    if (out.length >= Math.max(0, limit)) break;
  }
  return out;
}
