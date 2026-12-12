import { countProgramsByDistrict, listProgramsForLlms } from "@/lib/db";
import { CATEGORY_PAGES, SITE_DESCRIPTION, SITE_NAME, SITE_URL, SIDO_LIST, plainText } from "@/lib/site";
import { daysUntil, deadlineEnd } from "@/lib/deadline";
import { CALC_GUIDES } from "@/lib/calc-guides";
import { loadGuides } from "@/lib/guides";
import { loadCompares } from "@/lib/compares";
import { REGIONAL_HUBS } from "@/lib/compare-hubs";
import { GLOSSARY } from "@/lib/glossary";
import { isThinListing } from "@/lib/ad-policy";
import { normalizeSido } from "@/lib/regions";
import { loadCalcVerifiedDates } from "@/lib/calc-config";
import { RULES_YEAR, latestVerifiedAt, pickVerifiedAt } from "@/lib/calc-rules";

// 계산기별 주소 파라미터 예시 — lib/calc-params.ts 와 짝을 이룬다 (바꿔면 둘 다 고친다).
// AI 에이전트가 답변에 넣을 수 있는 링크의 기준이 된다.
const CALC_PARAMS: Record<string, { example: string; keys: string }> = {
  welfare: {
    example: "/calculator/welfare?household=3&income=450&age=youth",
    keys:
      "household(1~7인)·income(월 소득)·annual(연 총급여)·insurance(월 건강보험료, 원)·method(direct|withholding|insurance)·age(youth|middle|senior)·conditions(noHome,pregnant,newlywed,singleParent,disabled,student,worker,startup)",
  },
  unemployment: {
    example: "/calculator/unemployment?monthly=300&years=3&months=6&age=under50&hours=8",
    keys: "monthly(퇴직 전 월급)·years(피보험기간 년)·months(개월)·age(under50|over50)·hours(1일 소정근로시간)",
  },
  "parental-leave": {
    example: "/calculator/parental-leave?monthly=300&months=6&both=1",
    keys: "monthly(월 통상임금)·months(휴직 기간 1~18)·both(6+6 제도)",
  },
  "health-insurance": {
    example: "/calculator/health-insurance?monthly=300",
    keys: "monthly(월 보수, 보수월액)",
  },
  "earned-income": {
    example: "/calculator/earned-income?household=dual&pay=3000&assets=5000&late=0",
    keys: "household(single|singleEarner|dual)·pay(부부합산 총급여)·assets(가구원 재산)·late(기한 후 신청)",
  },
  "basic-pension": {
    example: "/calculator/basic-pension?household=couple&work=100&national=40&general=20000&area=metro",
    keys: "household(single|couple)·work(근로소득)·national(국민연금)·other(기타소득)·general(일반재산)·financial(금융재산)·debt(부채)·area(metro|city|rural)",
  },
  "jeonse-loan": {
    example: "/calculator/jeonse-loan?deposit=20000&income=4000&region=capital&newlywed=1",
    keys: "deposit(임차보증금)·income(연소득)·region(capital|local)·newlywed·youth·twoKids·newborn·dual(참·거짓)",
  },
  severance: {
    example: "/calculator/severance?join=2020-03-01&leave=2026-02-28&monthly=300&bonus=600",
    keys: "join(입사일)·leave(퇴사일)·monthly(월 평균임금)·bonus(연간 상여·연차수당)",
  },
  apartment: {
    example: "/calculator/apartment?noHomeYears=5&dependents=2&saveYears=10&saveMonths=3",
    keys: "noHomeYears(무주택 기간)·under30(만 30세 미만 미혼)·dependents(부양가족 수)·saveYears·saveMonths(청약통장 가입기간)",
  },
};

/** 분야별로 함께 보면 좋은 계산기 — 사업 줄 끝에 붙인다 */
const CATEGORY_TOOL: Record<string, { href: string; label: string }> = {
  주거: { href: "/calculator/jeonse-loan", label: "전세대출 한도·이자 계산기" },
  출산: { href: "/calculator/welfare", label: "복지 자격 진단" },
  육아: { href: "/calculator/parental-leave", label: "육아휴직 급여 계산기" },
  청년: { href: "/calculator/welfare", label: "복지 자격 진단" },
  창업: { href: "/calculator/earned-income", label: "근로·자녀장려금 계산기" },
};

// AI 검색(ChatGPT·Claude·Perplexity 등)이 사이트 구조를 빠르게 파악하도록 하는 안내문 (llmstxt.org 형식)
// 2026-12-03: 1시간 ISR → 배포 때 생성(docs/isr-cache.md). 새 글은 매일 재배포에서 들어간다.
export const revalidate = false;


export async function GET() {
  // 가이드·비교는 DB(curated_pages) 우선 — 정적 데이터는 fallback
  const [guides, compares, calcVerified] = await Promise.all([loadGuides(), loadCompares(), loadCalcVerifiedDates()]);
  // 계산기별 법정 기준 확인일 — DB(calc_rule.verified_at) → 가이드 확인일 → 코드 기본값 (2026-12-06)
  const calcAt = (g: { slug: string; checkedAt?: string }) => pickVerifiedAt(calcVerified[g.slug], g.slug, g.checkedAt);
  const latestCalcAt = latestVerifiedAt(Object.values(CALC_GUIDES).map(calcAt));
  const [programs, districts] = await Promise.all([
    listProgramsForLlms().catch(() => []),
    countProgramsByDistrict().catch(() => ({} as Record<string, Record<string, number>>)),
  ]);
  // 색인되는 시군구 허브만 (사이트맵과 같은 기준)
  const hubs = SIDO_LIST.flatMap((sido) => {
    const counts = districts[normalizeSido(sido) ?? sido] ?? {};
    return Object.entries(counts)
      .filter(([name, n]) => name && n > 0 && !isThinListing(n + (counts[""] ?? 0)))
      .map(([name]) => `- [${sido} ${name} 지원사업](${SITE_URL}/region/${encodeURIComponent(sido)}/${encodeURIComponent(name)})`);
  });
  const lines: string[] = [
    `# ${SITE_NAME}`,
    "",
    `> ${SITE_DESCRIPTION}`,
    "",
    "복지모아는 공식 정부 사이트가 아니며, 복지로·정부24·K-Startup 등 공공데이터를 모아 매일 갱신합니다.",
    "각 지원사업 페이지는 정부 원문을 바탕으로 대상·지원 내용·신청 방법·신청 기간을 쉬운 말로 정리하고, 원문 링크와 정보 확인일을 함께 제공합니다.",
    "신청은 각 페이지의 공식 사이트 링크에서 합니다. 데이터는 매일 자동으로 새로 받고, 각 페이지에 정보 확인일을 표시합니다.",
    `운영: 민간 개인 서비스 (소개: ${SITE_URL}/about, 문의: ${SITE_URL}/contact)`,
    "",
    // AI 에이전트가 먼저 집어 들 대표 경로 — 사업 글 목록보다 앞에 고정한다 (2026-12-04)
    "## 대표 경로 (먼저 보세요)",
    "",
    `- [생활 계산기 허브](${SITE_URL}/calculator): 실업급여·육아휴직·전세대출·퇴직금·근로장려금 등 ${Object.keys(CALC_GUIDES).length}종 — 주소 파라미터로 조건을 채워 답변에 링크할 수 있습니다`,
    `- [제도 비교 허브](${SITE_URL}/compare): 버팀목 vs 신생아 특례 같은 제도 비교표와 지역별 사망위로금·장학금·출산축하금 비교`,
    `- [전용 서식·공고문](${SITE_URL}/post/{slug}/download?i=0): 서식이 있는 공고는 상세 주소 끝에 /download?i=번호로 바로 내려받습니다 (번호는 0부터, 공고마다 최대 8개)`,
    `- [지금 신청 가능한 지원](${SITE_URL}/open): 마감임박·접수중·상시로 나눈 목록`,
    // 목록 API 안내 (2026-12-12). llms.txt 에는 공개 글을 전부 싣지만(아래 '## 지원사업'),
    // 사업이 더 늘면 이 API 로 offset 을 넘겨 나누어 받는 쪽이 낫다 — 응답에 다음 장 offset 이 있는지로 끝을 안다.
    `- 지원사업 목록 JSON: ${SITE_URL}/api/programs?pageSize=100&offset=0 — records(한 장 최대 100건)와 offset(다음 장 시작 위치)을 돌려줍니다. 응답에 offset 이 없으면 마지막 장입니다. 전체 건수는 ${SITE_URL}/api/stats`,
    `- 상세 하단 '같은 지역·같은 분야' 재료도 JSON 으로 있습니다: ${SITE_URL}/api/post/related?slug={slug}`,
    "",
    "## 주요 페이지",
    "",
    `- [전체 지원사업](${SITE_URL}/): 지역·분야별 검색`,
    `- [이번 주 새 지원·마감 임박](${SITE_URL}/latest): 최근 7일 새 공고와 7일 안에 마감하는 지원`,
    `- [상황별 지원 가이드](${SITE_URL}/guide): 신혼·퇴사·전세·청년·육아 상황별 준비서류와 신청 순서`,
    `- [제도 비교](${SITE_URL}/compare): 버팀목 vs 신생아 특례, 실업급여 vs 국민취업지원제도 등 중복 수혜 포함 비교`,
    `- [복지 용어 사전](${SITE_URL}/glossary): ${GLOSSARY.slice(0, 6).map((g) => g.term).join("·")} 등 ${GLOSSARY.length}개, 근거 법령 포함`,
    "",
    `## 생활 계산기 (${RULES_YEAR}년 법정 기준, 최근 확인 ${latestCalcAt})`,
    "",
    "각 계산기 페이지에는 법정 기준표(수급일수·보험료율·가구별 최대 지급액 등)가 HTML 표로 들어 있습니다 — 자바스크립트 없이 읽고 인용할 수 있습니다.",
    "주소 파라미터로 입력값을 미리 채울 수 있습니다. 그 링크를 누르면 조건이 채워진 계산 결과가 바로 뜹니다.",
    "",
    "계산기마다 법정 기준을 마지막으로 확인한 날짜가 다릅니다 — 아래 각 줄 끝의 확인일을 보세요. 수치가 바뀌면 그 계산기의 확인일이 그날로 갱신됩니다.",
    ...Object.values(CALC_GUIDES).map(
      (g) => `- [${g.name}](${SITE_URL}/calculator/${g.slug}): ${g.description} — 법정 기준 확인일 ${calcAt(g)}${CALC_PARAMS[g.slug] ? `\n  - 주소 예시: [${CALC_PARAMS[g.slug].example}](${SITE_URL}${CALC_PARAMS[g.slug].example}) — ${CALC_PARAMS[g.slug].keys}` : ""}`
    ),
    "",
    "계산기 주소 파라미터 규칙:",
    "- 금액은 원·만 원 어느 쪽으로도 넣을 수 있습니다: `300` = `3000000` = 300만 원, `20000` = 2억 원, `450만`·`2억` 표기도 됩니다.",
    "- 건강보험료(`insurance`)처럼 작은 금액은 원 단위로만 읽습니다(`50000` = 5만 원).",
    "- 참·거짓은 `1`·`0`, 날짜는 `YYYY-MM-DD` 입니다. 목록(`conditions`)은 쉼표로 이어 붙입니다.",
    "",
    "## 상황별 지원 가이드",
    "",
    ...guides.map((g) => `- [${g.title}](${SITE_URL}/guide/${g.slug}): ${g.short} — ${g.description}`),
    "",
    "## 제도 비교",
    "",
    ...compares.map((c) => `- [${c.title}](${SITE_URL}/compare/${c.slug}): ${c.short} — ${c.description}`),
    ...REGIONAL_HUBS.map(
      (h) => `- [${h.title}](${SITE_URL}/compare/regional/${h.slug}): ${h.short} — ${h.description}`
    ),
    "",
    "사업 글을 읽을 때 함께 보면 좋은 계산기:",
    `- 주거·전세·월세 → [전세대출 한도·이자 계산기](${SITE_URL}/calculator/jeonse-loan)`,
    `- 출산·육아 → [복지 자격 진단](${SITE_URL}/calculator/welfare)`,
    `- 청년·구직 → [복지 자격 진단](${SITE_URL}/calculator/welfare)`,
    `- 소득·생활비 → [근로·자녀장려금 계산기](${SITE_URL}/calculator/earned-income)`,
    "",
    "## 분야별",
    "",
    ...CATEGORY_PAGES.map((c) => `- [${c.label} 지원사업](${SITE_URL}/category/${c.slug}): ${c.intro}`),
    "",
    "## 지역별",
    "",
    ...SIDO_LIST.map((s) => `- [${s} 지원사업](${SITE_URL}/region/${encodeURIComponent(s)})`),
    ...(hubs.length ? ["", "## 시·군·구별", "", ...hubs] : []),
    "",
    "## 지원사업",
    "",
    "각 줄은 `마감일 · 지원 한도 · 지역 · 요약` 순서입니다(마감임박은 끝에 표시). 마감일이 지난 글과 마감이 지난 공고는 이 목록에 넣지 않습니다.",
    "이 목록은 지금 공개된 지원사업 전부입니다. 기계적으로 전체를 훑을 때는 위의 목록 JSON API 를 쓰세요.",
    "",
    ...programs.map((p) => {
      const where = [p.region, p.district].filter((v) => v && v !== "전국").join(" ") || "전국";
      const desc = plainText(p.summary) || `${p.category ?? ""} 지원사업`;
      const name = p.name.replace(/\[/g, "(").replace(/\]/g, ")");
      // 마감·지원 한도를 줄에 병기한다 — AI 에이전트가 본문을 열지 않고도 "지금 신청 가능한지"와
      // "얼마까지 주는지"를 답변에 넣을 수 있게(비즈모아 llms.txt 와 같은 형식, 2026-12-07).
      // 한도 칸은 문장인 경우가 많아 문장이 끝나는 곳에서 자른다 — 40자에서 뚝 자르면
      // "…횡성군 20만원으로 나" 처럼 읽히지 않는다.
      const end = deadlineEnd(p.application_end, p.deadline);
      const when = end ? `${end} 마감` : "상시·기한 확인";
      const rawAmount = plainText(p.amount ?? "").trim();
      const stop = rawAmount.search(/[.。!?]\s/);
      const firstSentence = stop > 0 ? rawAmount.slice(0, stop) : rawAmount;
      const amount = !firstSentence
        ? "공고 확인"
        : firstSentence.length > 40
          ? `${firstSentence.slice(0, 39).trim()}…`
          : firstSentence;
      const status = end && daysUntil(end) <= 7 ? " · 마감임박" : "";
      // 분야에 맞는 계산기로 한 번 더 이어 준다 — 에이전트가 “계산해 보기” 링크까지 함께 인용하게
      const tool = CATEGORY_TOOL[p.category ?? ""];
      const toolLine = tool ? ` · 함께: [${tool.label}](${SITE_URL}${tool.href})` : "";
      return `- [${name}](${SITE_URL}/post/${encodeURIComponent(p.slug)}): ${when} · 지원 ${amount} · ${where} · ${desc}${status}${toolLine}`;
    }),
    "",
    `사이트맵: ${SITE_URL}/sitemap.xml`,
  ];
  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "s-maxage=3600, stale-while-revalidate=86400" },
  });
}
