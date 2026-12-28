/**
 * 지역×상황 총정리 (/summary/[시도-상황]) — "서울 출산 지원금 총정리" 처럼 사람이 실제로 검색하는 묶음.
 *
 * 2026-12-17: 공고가 718건까지 늘었는데도 검색 유입이 7일 25건뿐이었다. 사람들이 검색창에 치는 말은
 * 개별 지자체 공고명(`OO시 OO수당 신청`)보다 **지역 + 상황**의 묶음(`서울 출산 지원금`, `경기 청년 월세`)이라,
 * 이미 DB 에 있는 공고를 지역×상황으로 다시 묶어 검색이 들어올 자리를 만든다.
 *
 * 이 파일은 **문구·분류·주소만** 정한다(순수 모듈 — 테스트가 그대로 부른다). 건수와 목록은 lib/db.ts 가
 * DB 에서 읽어 넘기고, 화면(app/summary/[slug])이 둘을 합쳐 그린다.
 *  - 분류는 DB `programs.category` 와 1:1 로 맞춘다(출산·육아·청년·주거·창업·기타복지) — 건수와 목록이 어긋나지 않게.
 *  - 금액·기한 같은 판단은 기존 계산기(lib/calc-rules.ts)·비교(lib/compares.ts)·가이드(lib/guides.ts)로 넘긴다.
 *  - 지역마다 다른 부분은 "지역 조례·공고에서 확인" 으로 남긴다 (확정해 주는 것처럼 쓰지 않는다).
 */

export interface SummarySituation {
  /** URL 두 번째 조각 — `서울-출산` 처럼 한글 그대로 (사람이 읽고 검색엔진도 낱말로 본다) */
  key: string;
  /** 화면에 보이는 이름 */
  label: string;
  /** 좁은 자리(칩·목차)에 쓰는 짧은 이름 */
  chip: string;
  /** DB programs.category 값 */
  category: string;
  /** 카드 한 줄 */
  short: string;
  /** 페이지 첫 문단 — 지역명·건수와 함께 이어 붙인다 */
  intro: string;
  /** 이 묶음을 찾는 사람 */
  who: string[];
  /** 신청 전에 확인할 것 — 지역 조례·기한처럼 지역마다 갈리는 부분 */
  check: string[];
  calculators: { href: string; label: string }[];
  compares: { href: string; label: string }[];
  guides: { href: string; label: string }[];
  faqs: { q: string; a: string }[];
  color: string;
}

export const SITUATIONS: SummarySituation[] = [
  {
    key: "출산",
    label: "출산·임신",
    chip: "출산",
    category: "출산",
    short: "출산축하금·산후조리비·임산부 교통비를 지역별로",
    intro:
      "출산 지원은 중앙정부 제도(첫만남이용권·부모급여)와 지자체 조례(출산축하금·산후조리비·교통비)가 겹쳐 있어, 사는 지역에 따라 받는 금액이 달라집니다. 아래 목록은 이 지역에서 지금 신청할 수 있는 사업과, 지역과 상관없이 받을 수 있는 전국 제도를 나눠 두었습니다.",
    who: ["출산을 앞두고 있거나 출산한 지 얼마 안 됐어요", "거주 지역 출산축하금이 얼마인지 궁금해요", "산후조리비·교통비를 어디서 신청하는지 모르겠어요"],
    check: [
      "지자체 출산축하금은 대개 **출생일 기준 거주 기간**(3~12개월)과 신청 기한이 따로 있어요. 이사 왔거나 출산 후 오래 지났다면 원문에서 기한부터 확인하세요.",
      "같은 이름의 사업도 시·군·구마다 금액과 지급 방식(현금·지역화폐)이 달라요. 표에 적힌 금액은 그 공고 기준입니다.",
      "부모급여·아동수당은 출생일부터 60일 안에 신청해야 출생한 달부터 소급돼요.",
    ],
    calculators: [
      { href: "/calculator/parental-leave", label: "육아휴직 급여 계산기" },
      { href: "/calculator/welfare", label: "복지 자격 진단" },
    ],
    compares: [{ href: "/compare/parental-vs-child-allowance", label: "육아휴직급여 vs 부모급여" }],
    guides: [{ href: "/guide/newlywed-pregnancy", label: "신혼·임신·난임 준비 패키지" }],
    faqs: [
      {
        q: "지자체 출산축하금과 첫만남이용권을 같이 받을 수 있나요?",
        a: "네, 별개 제도예요. 첫만남이용권은 첫째 200만 원·둘째부터 300만 원으로 국비 바우처이고, 지자체 출산축하금은 그 지역 조례로 따로 지급돼요. 두 가지를 함께 받는 경우가 대부분이지만 지급 시기와 방식은 지역마다 달라요.",
      },
      {
        q: "출산축하금은 언제까지 신청해야 하나요?",
        a: "지역마다 달라요. 출생일부터 3개월·6개월·12개월까지 등 조례에 정해져 있고, 기한이 지나면 받지 못하는 경우가 많아요. 이 지역 사업의 신청 기한은 각 공고 원문에서 확인하세요.",
      },
      {
        q: "산후조리비는 누구나 받을 수 있나요?",
        a: "지원 대상과 금액이 지자체마다 달라요. 소득 기준을 두는 곳, 둘째부터 금액을 올리는 곳, 산후조리원 이용에만 쓰도록 정하는 곳이 있어요. 신청 전에 우리 지역 조례와 공고를 함께 보세요.",
      },
    ],
    color: "#B84A63",
  },
  {
    key: "육아",
    label: "육아·돌봄",
    chip: "육아",
    category: "육아",
    short: "부모급여·보육료·아이돌봄·다자녀 혜택을 한 번에",
    intro:
      "육아 지원은 아이 나이와 맞벌이 여부에 따라 받는 것이 달라집니다. 부모급여·아동수당처럼 전국 공통 제도와, 보육료·아이돌봄·다자녀 혜택처럼 지역이 더하는 지원을 나눠서 보세요.",
    who: ["0~7세 아이를 키우고 있어요", "맞벌이라 돌봄 공백이 걱정돼요", "둘째 이상이라 추가로 받을 수 있는 게 궁금해요"],
    check: [
      "부모급여는 0세 월 100만 원·1세 월 50만 원이고, 어린이집을 다니면 보육료로 먼저 쓰여 현금은 차액만 들어와요.",
      "지자체 육아 지원은 대개 **아이 나이 + 지역 거주 기간**을 함께 봐요. 전입한 지 오래되지 않았다면 공고의 거주 요건을 확인하세요.",
      "같은 지원이라도 신청 창구가 시·군·구청, 주민센터, 온라인(정부24)으로 나뉘어 있어요.",
    ],
    calculators: [
      { href: "/calculator/parental-leave", label: "육아휴직 급여 계산기" },
      { href: "/calculator/earned-income", label: "근로·자녀장려금 계산기" },
    ],
    compares: [{ href: "/compare/parental-vs-child-allowance", label: "육아휴직급여 vs 부모급여" }],
    guides: [{ href: "/guide/childcare", label: "육아·돌봄 가구 지원 패키지" }],
    faqs: [
      {
        q: "부모급여와 아동수당은 같이 받을 수 있나요?",
        a: "네, 재원이 달라 함께 받아요. 부모급여는 2세 미만 아동(0세 월 100만 원·1세 월 50만 원), 아동수당은 만 9세 미만 아동 월 10만 원이에요. 둘 다 출생일부터 60일 안에 신청하면 출생한 달부터 소급돼요.",
      },
      {
        q: "맞벌이인데 아이돌봄서비스 지원을 받을 수 있나요?",
        a: "맞벌이 가구는 우선 지원 대상이에요. 소득 기준(기준 중위소득 대비)에 따라 정부지원 비율이 달라지고, 이용 시간과 본인부담금은 서비스 종류에 따라 정해져요.",
      },
      {
        q: "지자체 육아수당은 소득과 상관없이 나오나요?",
        a: "지역마다 달라요. 소득 기준 없이 아이 수와 나이만 보는 곳이 있는가 하면, 기준 중위소득 몇 % 이하로 정하는 곳도 있어요. 이 지역 사업의 자격은 아래 목록의 각 공고에서 확인하세요.",
      },
    ],
    color: "#B07B1E",
  },
  {
    key: "청년",
    label: "청년·구직",
    chip: "청년",
    category: "청년",
    short: "청년 월세·자산형성·취업 지원을 지역과 전국으로",
    intro:
      "청년 지원은 크게 세 갈래예요. 월세·전세처럼 주거비를 덜어 주는 것, 청년도약계좌·내일저축계좌처럼 목돈을 만드는 것, 취업 준비를 돕는 것입니다. 나이와 소득 기준이 제도마다 달라 하나씩 확인하는 게 좋아요.",
    who: ["만 19~39세 청년이에요", "월세·생활비 부담이 커요", "취업 준비 중이라 소득이 일정하지 않아요"],
    check: [
      "청년 지원은 **만 나이 기준일**이 제도마다 달라요(만 34세·39세 등). 신청일 기준인지, 공고일 기준인지 원문에서 확인하세요.",
      "지자체 청년 지원은 대개 **본인 거주(주민등록)** 를 봐요. 부모 집에 주소를 두고 따로 살면 대상이 아닐 수 있어요.",
      "청년도약계좌·청년내일저축계좌처럼 가입 기간이 긴 제도는 중도 해지 조건도 함께 보세요.",
    ],
    calculators: [
      { href: "/calculator/earned-income", label: "근로·자녀장려금 계산기" },
      { href: "/calculator/jeonse-loan", label: "전세대출 한도·이자 계산기" },
    ],
    compares: [{ href: "/compare/unemployment-vs-national", label: "실업급여 vs 국민취업지원제도" }],
    guides: [{ href: "/guide/single-youth", label: "1인가구·청년 지원 패키지" }],
    faqs: [
      {
        q: "청년 월세 지원은 어디서 신청하나요?",
        a: "거주지 시·군·구가 공고하고, 접수도 그 지자체 창구(홈페이지·주민센터)에서 해요. 접수 기간이 짧고 예산이 차면 조기 마감되니, 공고가 뜨면 서류를 미리 준비하는 게 좋아요.",
      },
      {
        q: "청년도약계좌와 청년내일저축계좌를 같이 할 수 있나요?",
        a: "두 제도는 가입 조건이 달라 소득이 낮으면 둘 다 조건에 맞을 수 있지만, 실제 가입은 은행 심사와 정부 예산 상황에 따라 정해지고 중복 가입이 제한되는 경우가 있어요. 신청 전에 취급 기관에 확인하세요.",
      },
      {
        q: "지자체 청년수당은 소득 기준이 있나요?",
        a: "지역마다 달라요. 소득·재산 기준을 두는 곳, 미취업 기간을 보는 곳, 거주 기간만 보는 곳이 있어요. 아래 목록에서 이 지역 사업의 자격 요건을 확인하세요.",
      },
    ],
    color: "#75478C",
  },
  {
    key: "주거",
    label: "주거·전세·월세",
    chip: "주거",
    category: "주거",
    short: "월세 지원·주거급여·전세자금·집수리까지",
    intro:
      "주거 지원은 '돈을 빌려 주는 것(전세자금 대출)'과 '돈을 주는 것(월세·주거급여·집수리)'이 섞여 있어 헷갈리기 쉬워요. 갚아야 하는 지원인지 아닌지부터 구분해서 보세요.",
    who: ["전세·월세 계약을 앞두고 있어요", "월세나 관리비 부담이 커요", "집수리·보일러 교체 지원을 찾고 있어요"],
    check: [
      "전세자금대출은 **잔금일·전입일 중 빠른 날부터 3개월 안**에 신청해야 해요. 기한을 넘기면 받을 수 없어요.",
      "월세 지원은 대개 무주택 + 소득·재산 기준 + 거주 기간을 함께 봐요. 계약서·확정일자가 있어야 인정되는 경우가 많아요.",
      "주거급여는 기준 중위소득 48% 이하가 대상이에요. 소득인정액은 재산을 월 소득으로 환산해 계산하니, 계산기로 먼저 확인해 보세요.",
    ],
    calculators: [
      { href: "/calculator/jeonse-loan", label: "전세대출 한도·이자 계산기" },
      { href: "/calculator/welfare", label: "복지 자격 진단" },
      { href: "/calculator/apartment", label: "청약 가점 계산기" },
    ],
    compares: [
      { href: "/compare/jeonse-loan", label: "버팀목 vs 신생아 특례대출" },
      { href: "/compare/didimdol-vs-jeonse-loan", label: "디딤돌대출 vs 버팀목" },
    ],
    guides: [{ href: "/guide/jeonse-home", label: "전세·내집마련 준비 패키지" }],
    faqs: [
      {
        q: "월세 지원과 주거급여를 같이 받을 수 있나요?",
        a: "제도마다 정한 중복 기준이 달라요. 주거급여를 받는 중에는 지자체 월세 지원 대상에서 빠지는 경우가 많아, 신청 전에 두 제도의 중복 수혜 조건을 확인해야 해요.",
      },
      {
        q: "전세자금대출은 언제까지 신청해야 하나요?",
        a: "신규 계약은 잔금일과 전입일 중 빠른 날부터 3개월 안이에요. 갱신 계약은 기존 대출 만기 전에 신청해야 하고, 기한이 지나면 새로 받을 수 없어요.",
      },
      {
        q: "집수리 지원은 소유자만 받을 수 있나요?",
        a: "지자체마다 달라요. 자가 소유자를 대상으로 하는 사업이 많은데, 임차인에게도 일부 지원하는 사업(보일러·단열 등)이 있어요. 공고의 대상 조건을 확인하세요.",
      },
    ],
    color: "#4A8757",
  },
  {
    key: "창업",
    label: "창업·자영업",
    chip: "창업",
    category: "창업",
    short: "사업화 자금·공간·멘토링 지원을 지역별로",
    intro:
      "창업 지원은 사업화 자금(융자·보조금), 공간(입주·보육센터), 멘토링·교육으로 나뉩니다. 지자체 사업은 대개 **사업장 소재지나 대표자 거주지**를 보기 때문에, 지역별로 대상이 갈려요.",
    who: ["예비창업자이거나 3년 안에 창업했어요", "사업화 자금(융자·보조금)을 찾고 있어요", "지역 창업 지원 프로그램이 있는지 궁금해요"],
    check: [
      "지자체 창업 지원은 **사업장 소재지 또는 대표자 주소**가 그 지역이어야 하는 경우가 많아요. 이사 계획이 있다면 원문을 먼저 보세요.",
      "융자(대출)와 보조금(지원금)을 구분해서 보세요. 갚아야 하는 돈인지 아닌지가 사업 계획에 큰 차이를 만들어요.",
      "같은 사업을 정부(K-Startup)와 지자체가 함께 운영하기도 해요. 신청 창구가 하나로 정해져 있는지 확인하세요.",
    ],
    calculators: [
      { href: "/calculator/welfare", label: "복지 자격 진단" },
      { href: "/calculator/health-insurance", label: "건강보험료 계산기" },
    ],
    compares: [],
    guides: [],
    faqs: [
      {
        q: "지자체 창업 지원금은 갚아야 하나요?",
        a: "사업마다 달라요. 보조금(지원금)은 갚지 않지만, 융자는 정해진 기간에 원금과 이자를 갚아야 해요. 공고의 '지원 형태'와 '상환 조건'을 꼭 확인하세요.",
      },
      {
        q: "예비창업자도 지자체 지원을 받을 수 있나요?",
        a: "많은 지자체 사업이 예비창업자(사업자등록 전)를 대상으로 해요. 다만 지원금을 받은 뒤 일정 기간 안에 창업해야 하는 조건이 붙기도 해요.",
      },
      {
        q: "폐업 후 재창업도 지원 대상인가요?",
        a: "지역·사업마다 달라요. 재창업을 별도로 지원하는 사업도 있지만, 이전 사업의 정산·세금 문제가 정리되지 않으면 신청이 막히기도 해요.",
      },
    ],
    color: "#3B7392",
  },
  {
    key: "생활",
    label: "생활·의료비",
    chip: "생활",
    category: "기타복지",
    short: "의료비·생활 안정·취약계층 지원을 모아서",
    intro:
      "분야를 하나로 묶기 어려운 생활 지원을 모았습니다. 의료비, 장애인·어르신 지원, 긴급 생계비처럼 갑자기 필요해지는 지원이 여기에 들어와요.",
    who: ["갑자기 의료비나 생계비가 필요해졌어요", "장애인·어르신·한부모 가구 지원을 찾고 있어요", "복지 제도를 어디서부터 봐야 할지 모르겠어요"],
    check: [
      "의료비 지원은 대개 **건강보험 본인부담금**을 기준으로 해요. 병원에서 받은 진료비 영수증·세부내역서가 필요해요.",
      "긴급 생계비·위기 지원은 소득 기준과 함께 **갑작스러운 사유**(질병·실직·재난)를 봐요. 사유를 증명하는 서류를 준비하세요.",
      "복지 자격은 소득인정액(소득 + 재산 환산)으로 판정해요. 받을 수 있는 지원이 여러 개라면 계산기로 한 번에 확인해 보세요.",
    ],
    calculators: [
      { href: "/calculator/welfare", label: "복지 자격 진단" },
      { href: "/calculator/health-insurance", label: "건강보험료 계산기" },
      { href: "/calculator/basic-pension", label: "기초연금 계산기" },
    ],
    compares: [{ href: "/compare/basic-pension-vs-national", label: "기초연금 vs 국민연금" }],
    guides: [{ href: "/guide/single-youth", label: "1인가구·청년 지원 패키지" }],
    faqs: [
      {
        q: "의료비 지원과 건강보험 본인부담 환급은 다른가요?",
        a: "달라요. 건강보험 환급은 이미 낸 본인부담금 중 기준을 넘는 금액을 돌려주는 제도이고, 지자체 의료비 지원은 그 지역 조례로 정한 대상에게 따로 주는 지원이에요. 두 가지를 함께 받을 수 있는지는 사업마다 달라요.",
      },
      {
        q: "긴급복지지원은 누가 신청할 수 있나요?",
        a: "갑작스러운 위기 상황(주소득자 사망·질병·실직 등)으로 생계가 어려워진 가구가 대상이에요. 소득·재산 기준과 위기 사유를 함께 보고, 주민센터나 보건복지상담센터(129)에서 상담할 수 있어요.",
      },
      {
        q: "장애인 지원은 등록해야 받을 수 있나요?",
        a: "대부분 장애인 등록(장애인증명서)을 확인해요. 등록 전이라도 신청 가능한 사업이 있으니, 공고의 제출 서류를 먼저 확인하세요.",
      },
    ],
    color: "#45608F",
  },
];

/** 페이지를 색인할 최소 건수 — 실제 목록 수(지역 + 전국)로 판정한다 */
export const SUMMARY_MIN_ITEMS = 8;

/**
 * 색인할 **지역 사업** 최소 건수.
 * 전국 제도만 많은 조합(지자체 사업 1~2건)까지 페이지로 만들면, 지역만 바꾼 거의 같은 화면이 수십 개
 * 생겨 얕은 페이지가 된다(애드센스·검색 모두 손해). 지역 색이 있는 조합만 연다.
 */
export const SUMMARY_MIN_LOCAL = 3;

/** 이 조합을 색인·광고 대상으로 열까 — 화면·사이트맵·목록·llms.txt 가 같은 함수를 쓴다 */
export function summaryIndexable(local: number, national: number): boolean {
  return local >= SUMMARY_MIN_LOCAL && local + national >= SUMMARY_MIN_ITEMS;
}
/**
 * 상황별 가이드(/guide/<slug>) → 이 묶음의 키.
 * 가이드는 "무엇을 어떤 순서로"를, 총정리는 "우리 지역에서는 무엇을"을 맡는다 — 가이드 하단에서 이어 준다.
 */
export const GUIDE_SITUATION: Record<string, string> = {
  "newlywed-pregnancy": "출산",
  childcare: "육아",
  "single-youth": "청년",
  "after-quitting": "청년",
  "jeonse-home": "주거",
};

export function situationByKey(key: string): SummarySituation | null {
  return SITUATIONS.find((s) => s.key === key) ?? null;
}

export function situationByCategory(category: string): SummarySituation | null {
  return SITUATIONS.find((s) => s.category === category) ?? null;
}

/**
 * 화면 문구의 `**굵게**` 표시를 `<strong>` 으로 바꾼다 — intro·check 가 같은 규칙으로 굵게 보이게.
 *
 * 이 파일의 고정 문구만 넣는다(사용자·DB 입력을 넣지 말 것 — dangerouslySetInnerHTML 로 그린다).
 * 2026-12-28: 창업 intro 의 `**사업장 소재지나 대표자 거주지**` 가 별표 그대로 보이던 것을 check 와
 * 같은 변환으로 통일했다.
 */
export function emphasize(text: string): string {
  return text.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

/** `/summary/서울-출산` — 시도와 상황을 붙여 한 조각으로 쓴다(계층 주소를 늘리지 않는다) */
export function summarySlug(sido: string, key: string): string {
  return `${sido}-${key}`;
}

export function summaryHref(sido: string, key: string): string {
  return `/summary/${encodeURIComponent(summarySlug(sido, key))}`;
}

/**
 * 주소 조각 → { sido, key }. 모르는 시도·상황이면 null(페이지는 notFound).
 * `%2D` 로 인코딩돼 들어와도, 끝의 `-` 가 남아도 받아 준다.
 */
export function parseSummarySlug(raw: string): { sido: string; situation: SummarySituation } | null {
  const text = decodeURIComponent(raw).trim();
  const at = text.lastIndexOf("-");
  if (at <= 0 || at === text.length - 1) return null;
  const sido = text.slice(0, at).trim();
  const situation = situationByKey(text.slice(at + 1).trim());
  if (!situation) return null;
  return { sido, situation };
}

/** 제목 — 지역 + 상황 + 건수. 검색어("서울 출산 지원금")와 화면 제목을 맞춘다 */
export function summaryTitle(sido: string, situation: SummarySituation, count: number | null): string {
  const tail = count && count > 0 ? ` ${count}건` : "";
  return `${sido} ${situation.label} 지원금 총정리${tail} (2026)`;
}

/** 메타 설명 — 실제 건수와 마감 임박 수를 넣어 페이지마다 내용이 겹치지 않게 한다 */
export function summaryDescription(args: {
  sido: string;
  situation: SummarySituation;
  local: number;
  national: number;
  closing: number;
}): string {
  const { sido, situation, local, national, closing } = args;
  const parts = [
    `${sido}에서 지금 신청할 수 있는 ${situation.label} 지원 ${local}건과 전국 제도 ${national}건을 한 번에 모았어요.`,
    closing > 0 ? `이 중 ${closing}건은 7일 안에 마감돼요.` : "",
    "지자체 사업과 전국 제도를 나눠 마감이 가까운 순서로 정리했고, 신청 조건·기한·준비서류는 각 공고로 이어집니다.",
  ];
  return parts.filter(Boolean).join(" ");
}
