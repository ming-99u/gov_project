import { countProgramsByDistrict, countProgramsByRegionCategory, listProgramsForLlms } from "@/lib/db";
import { CATEGORY_PAGES, SITE_DESCRIPTION, SITE_NAME, SITE_URL, SIDO_LIST } from "@/lib/site";
import { CALC_GUIDES } from "@/lib/calc-guides";
import { loadGuides } from "@/lib/guides";
import { loadCompares } from "@/lib/compares";
import { REGIONAL_HUBS } from "@/lib/compare-hubs";
import { GLOSSARY } from "@/lib/glossary";
import { isThinListing } from "@/lib/ad-policy";
import { normalizeSido } from "@/lib/regions";
import { SITUATIONS, summaryHref, summaryIndexable } from "@/lib/summary-hubs";
import { loadCalcVerifiedDates } from "@/lib/calc-config";
import { RULES_YEAR, latestVerifiedAt, pickVerifiedAt } from "@/lib/calc-rules";
import { isClosingSoon, programEnd, programLine, recentPrograms } from "@/lib/llms-programs";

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
  salary: {
    example: "/calculator/salary?annual=4000&meal=20&family=1&kids=0",
    keys: "annual(연봉)·meal(비과세 월액)·family(부양가족 수, 본인 포함)·kids(자녀세액공제 자녀 수)",
  },
  "weekly-holiday-pay": {
    example: "/calculator/weekly-holiday-pay?hourly=10700&days=5&hours=4&deduct=none",
    keys: "hourly(시급, 원)·days(1주 근무일)·hours(하루 근무시간)·deduct(none|insurance|freelance)",
  },
  "year-end-tax": {
    example: "/calculator/year-end-tax?pay=4000&paid=150&family=1&credit=1500&debit=500",
    keys: "pay(총급여)·paid(이미 낸 소득세)·family·kids·creditKids·credit·debit·pensionSavings·irp·rent·lifeInsurance·medical·education",
  },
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
  // 이 파일에 실을 몇 건 — 7일 안에 마감하는 것부터(마감 가까운 순), 모자라면 최근 수집순으로 채운다.
  // 전수 목록은 /llms-full.txt 에 있다(2026-12-14 분할).
  const closingSoon = programs
    .filter((p) => isClosingSoon(p))
    .sort((a, b) => (programEnd(a) ?? "9999-12-31").localeCompare(programEnd(b) ?? "9999-12-31"));
  const closingSoonSample = [...closingSoon.slice(0, 20)];
  const shownSlugs = new Set(closingSoonSample.map((p) => p.slug));
  if (closingSoonSample.length < 20) {
    for (const p of programs) {
      if (closingSoonSample.length >= 20) break;
      if (shownSlugs.has(p.slug)) continue;
      closingSoonSample.push(p);
      shownSlugs.add(p.slug);
    }
  }
  // 2026-12-29: 마감임박 20건이 차면 최근 올라온 글이 한 건도 안 실리던 문제 — 최신 수집 10~15건을 별도 섹션으로 더한다.
  // 2026-12-30: 하루 신규 30건 발행이 이어져도 신규의 절반 이상이 실리게 15 → 20건 (파일 크기 66KB → 약 68KB).
  // 2026-12-31: 신규·갱신 34건 중 23건만 실려 고조회 신규 글(인천 맘편한 산후조리비 등)이 빠졌다 — 20 → 40건
  //            (하루 신규 상한 30건을 다 덮고, 파일은 약 82KB — llms-full 500KB 상한 대비 작게 유지).
  // programs 는 collected_at 내림차순(최신 수집 먼저)이고, 위 마감임박 목록에 이미 실린 글은 뺀다.
  const recentSample = recentPrograms(programs, shownSlugs, 40);
  // 색인되는 시군구 허브만 (사이트맵과 같은 기준)
  const hubs = SIDO_LIST.flatMap((sido) => {
    const counts = districts[normalizeSido(sido) ?? sido] ?? {};
    return Object.entries(counts)
      .filter(([name, n]) => name && n > 0 && !isThinListing(n + (counts[""] ?? 0)))
      .map(([name]) => `- [${sido} ${name} 지원사업](${SITE_URL}/region/${encodeURIComponent(sido)}/${encodeURIComponent(name)})`);
  });
  // 지역×상황 총정리 — 건수 많은 조합 12개만 (전체 목록은 /summary 가 맡는다. 이 파일은 작게 유지)
  const regionCategory = await countProgramsByRegionCategory().catch(
    () => ({} as Record<string, Record<string, number>>)
  );
  const summaryHubs = SIDO_LIST.flatMap((sido) =>
    SITUATIONS.map((situation) => {
      const local = regionCategory[sido]?.[situation.category] ?? 0;
      const national = regionCategory["전국"]?.[situation.category] ?? 0;
      return { sido, key: situation.key, title: `${sido} ${situation.label} 지원금 총정리`, count: local, total: local + national };
    })
  )
    .filter((h) => summaryIndexable(h.count, h.total - h.count))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);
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
    `- [전체 지원사업 목록 목차](${SITE_URL}/llms-full.txt): 공개된 지원사업 전부를 300건씩 나눈 파일 안내 — 한 파일이 500KB 를 넘지 않게 나누었습니다(${SITE_URL}/llms-full-1.txt …). 이 파일은 요약·허브만 담아 작게 둡니다`,
    // 목록 API 안내 (2026-12-12). 2026-12-14: 예시를 그대로 복사해 부를 수 있게 고쳤다 —
    // 한글 값을 인코딩 없이 보내면 Next 가 400 으로 끊는다(`?cat=주거` → 400, 0바이트).
    `- 지원사업 목록 JSON: ${SITE_URL}/api/programs?pageSize=100&offset=0 — records(한 장 최대 100건)와 offset(다음 장 시작 위치)을 돌려줍니다. 응답에 offset 이 없으면 마지막 장입니다. 전체 건수는 ${SITE_URL}/api/stats`,
    `  - 분야·지역으로 걸러 받을 때: ${SITE_URL}/api/programs?cat=%EC%A3%BC%EA%B1%B0&region=%EC%84%9C%EC%9A%B8&pageSize=100 — cat 은 주거·출산·육아·청년·창업 등, region 은 서울·경기 등 시·도 이름`,
    `  - **한글 값은 퍼센트 인코딩해서 보내세요.** \`cat=주거\`·\`region=서울\` 처럼 날로 보내면 400(빈 응답)이 돌아옵니다`,
    // 글 한 건 JSON (2026-12-16). 경로형을 먼저 적는다 — REST 모양으로 부르는 에이전트가 404 를 받던 자리다.
    `- 글 한 건 JSON: ${SITE_URL}/api/post/%EC%8A%AC%EB%9F%AC%EA%B7%B8 — 상세 주소의 슬러그를 그대로 붙입니다(한글은 퍼센트 인코딩). ${SITE_URL}/api/post?slug=%EC%8A%AC%EB%9F%AC%EA%B7%B8 로 보내도 같은 응답(record)입니다. 글을 찾을 수 없으면 404`,
    // 2026-12-17: 말로 된 자리표시자만으로는 그대로 부를 수 없어 실제 슬러그로 호출 예시를 붙인다
    `  - 호출 예시: ${SITE_URL}/api/post/%EC%84%B1%EB%82%A8%EC%8B%9C-1%EC%9D%B8%EA%B0%80%EA%B5%AC-%EA%B0%84%EB%B3%91%EB%B9%84-%EC%A7%80%EC%9B%90-1%EC%9D%BC-%EC%B5%9C%EB%8C%80-10%EB%A7%8C%EC%9B%90-%EC%97%B0-7%EC%9D%BC-416cb01f — 상세 주소 /post/{slug} 의 슬러그를 그대로 붙인 경로형`,
    `- 상세 하단 '같은 지역·같은 분야' 재료도 JSON 으로 있습니다: ${SITE_URL}/api/post/related?slug=%EC%83%81%EC%84%B8-%EC%8A%AC%EB%9F%AC%EA%B7%B8&cat=%EC%A3%BC%EA%B1%B0&region=%EC%84%9C%EC%9A%B8 — cat·region 을 빼고 slug 만 보내도 그 글의 분야·지역으로 골라 줍니다. 글을 찾을 수 없으면 빈 배열입니다`,
    "",
    "## 주요 페이지",
    "",
    `- [전체 지원사업](${SITE_URL}/): 지역·분야별 검색`,
    `- [이번 주 새 지원·마감 임박](${SITE_URL}/latest): 최근 7일 새 공고와 7일 안에 마감하는 지원`,
    `- [상황별 지원 가이드](${SITE_URL}/guide): 신혼·퇴사·전세·청년·육아 상황별 준비서류와 신청 순서`,
    `- [지역별 총정리](${SITE_URL}/summary): 시도×상황(출산·육아·청년·주거·창업·생활)으로 묶은 지원금 목록`,
    ...summaryHubs.map((h) => `  - [${h.title}](${SITE_URL}${summaryHref(h.sido, h.key)}): ${h.count}건`),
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
    "## 지원사업 (마감임박 먼저)",
    "",
    "공개된 지원사업은 모두 " + String(programs.length) + "건입니다. 아래는 그중 7일 안에 마감하는 글(최대 20건)과 최근 올라온·갱신된 글(최대 40건, 별도 섹션)을 추렸습니다.",
    "각 줄은 `마감일 · 지원 한도 · 지역 · 요약` 순서입니다(마감임박은 끝에 표시).",
    // 2026-12-14: 예전에는 공개 글 전부(607건)를 이 파일에 실어 377KB 가 됐다 — 모델이 한 번에 읽기 어렵고
    // 링크 1,148개 중 대부분이 글 목록이었다. 전수 목록은 /llms-full.txt 로 옮기고, 여기에는
    // '지금 쓸모 있는 몇 건'만 둔다(마감임박 → 최근 등록 순).
    ...closingSoonSample.map((p) => programLine(p, SITE_URL)),
    "",
    ...(recentSample.length
      ? [
          "## 최근 올라온 지원사업",
          "",
          "새로 올라왔거나 내용이 바뀐 지원사업입니다(최신 수집 순). 위 마감임박 목록에 이미 실린 글은 뺐습니다.",
          ...recentSample.map((p) => programLine(p, SITE_URL)),
          "",
        ]
      : []),
    `- [지원사업 전체 목록 목차 (${programs.length}건)](${SITE_URL}/llms-full.txt): 300건씩 나눈 파일 안내 — 첫 파일 ${SITE_URL}/llms-full-1.txt · 각 줄은 마감일·지원 한도·지역·요약`,
    `- [llms-full 목차](${SITE_URL}/llms-full.txt): 전체 목록을 300건씩 나눈 파일의 번호·범위 안내`,
    `- [지금 신청 가능한 지원](${SITE_URL}/open): 마감임박·접수중·상시로 나눈 목록`,
    `- [이번 주 새 지원·마감 임박](${SITE_URL}/latest): 최근 7일 새 공고`,
    "",
    `사이트맵: ${SITE_URL}/sitemap.xml`,
  ];
  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "s-maxage=3600, stale-while-revalidate=86400" },
  });
}
