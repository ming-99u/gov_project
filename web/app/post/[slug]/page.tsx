import { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import AdGate from "@/components/AdGate";
import BackButton from "@/components/BackButton";
import ProgramCard from "@/components/ProgramCard";
import { findPostBySlug, findProgramForDetail, isExpired, listFallbackPrograms, listRelatedPrograms, listProgramChanges, listSameRegionPrograms, listSitemapPrograms } from "@/lib/db";
import { normalizeSido } from "@/lib/regions";
import { sigunguListFor } from "@/lib/sigungu";
import { CATEGORY_COLORS, categoryLabel } from "@/lib/constants";
import { SITE_NAME, SITE_URL, categoryPageByCategory, metaDescription, plainText } from "@/lib/site";
import { programDescription, programTitle } from "@/lib/seo";
import { parseGuide, type ProgramGuide } from "@/lib/program-guide";
import ProgramGuideSections, { GuideQuick } from "@/components/ProgramGuideSections";
import AlertCta from "@/components/AlertCta";
import TrackedLink from "@/components/TrackedLink";
import MedianIncomeBox from "@/components/MedianIncomeBox";
import GlossaryBox from "@/components/GlossaryBox";
import ProgramChanges from "@/components/ProgramChanges";
import ProgramReviews, { ReviewTeaser } from "@/components/ProgramReviews";
import CommunityProgramReviews from "@/components/CommunityProgramReviews";
import { listProgramPosts } from "@/lib/community";
import { extractMedianPercents } from "@/lib/median-threshold";
import { findTerms } from "@/lib/glossary";
import BookmarkButton from "@/components/BookmarkButton";
import ShareButtons from "@/components/ShareButtons";
import StickyApplyBar from "@/components/StickyApplyBar";
import { deadlineDisplay } from "@/lib/deadline";
import { applyMode, extractApplyUrl, linkifyHtml, type ApplyMode } from "@/lib/apply";
import { resolveDetailBlocks, type DetailBlocks, type DetailSource } from "@/lib/detail-blocks";
import DocChecklist from "@/components/DocChecklist";
import PitfallsBlock from "@/components/PitfallsBlock";
import YearChangesBlock from "@/components/YearChangesBlock";
import DetailFloatingNav from "@/components/DetailFloatingNav";

export const revalidate = 300; // 5분마다 새로 만듦 (DB 조회도 5분 캐시)

/**
 * 빌드할 때 공개 글의 페이지를 **미리 다 그려** R2 ISR 캐시에 넣어 둔다.
 *
 * 2026-11-25 이전에는 빈 배열이라, 배포 뒤 각 상세 주소의 첫 요청이 그 자리에서 서버 렌더를 했다.
 * 그 렌더(본문 HTML 가공 + React 렌더)가 Workers 무료 플랜 CPU 10ms 를 넘겨 간헐 503(1102)/500 이 났다
 * (미국 엣지에서 142개 중 73건 실패). 만들어 둔 페이지는 캐시에서 바로 나가서 렌더를 하지 않는다.
 * 배포에 없는 새 글은 dynamicParams(기본 true)로 첫 요청 때 그리고, 이후 revalidate 로 갱신된다.
 */
export async function generateStaticParams() {
  // 빌드 때 DB 를 못 읽어도 배포는 되어야 한다 — 그때는 지금처럼 첫 요청이 그린다
  const rows = await listSitemapPrograms().catch(() => []);
  return rows.filter((p) => !!p.slug).slice(0, 400).map((p) => ({ slug: p.slug }));
}

const SOURCE_LABEL: Record<string, string> = {
  bokjiro_local: "복지로 (지자체 복지서비스)",
  bokjiro_national: "복지로 (중앙부처 복지서비스)",
  gov24: "정부24",
  kstartup: "K-Startup",
  youth: "온통청년",
  childcare: "아이사랑",
};

/** "제주특별자치도" + "주택토지과" → "제주특별자치도 주택토지과". 부서명에 기관이 이미 들어 있으면 그대로 */
function agencyLabel(provider?: string | null, agency?: string | null): string | undefined {
  const p = (provider ?? "").trim();
  const a = (agency ?? "").trim();
  if (p && a) return a.includes(p) ? a : `${p} ${a}`;
  return a || p || undefined;
}

/** 옛 크롤링 본문HTML에서 실제 내용(div.content)만 추출 후 정리 */
function extractBodyContent(html: string): string {
  const match = html.match(/<div[^>]*class=["']content["'][^>]*>([\s\S]*?)<\/div>\s*(?:<!--|<input)/);
  const raw = match ? match[1].trim() : html;
  return raw
    .replace(/\t+/g, "")
    .replace(/(<br\s*\/?>[\s\n\r]*){2,}/gi, "</p><p>")
    .replace(/^/, "<p>")
    .replace(/$/, "</p>")
    .trim();
}

/**
 * MCP 2차 가공 content_html 정리
 * - 맨 위 요약 섹션은 페이지 상단 리드 문장으로 따로 보여주므로 제거
 * - h3 → h2 (페이지 h1 아래 위계)
 * - "신청은 이렇게" 앞에서 둘로 나눠 그 사이에 본문 광고를 둔다 (그 섹션이 없으면 본문 끝에)
 */
function splitRefinedHtml(html: string, hasContact = false): [string, string] {
  let cleaned = html
    .replace(/<section class="program-summary">[\s\S]*?<\/section>\s*/i, "")
    .replace(/<h3>/g, "<h2>")
    .replace(/<\/h3>/g, "</h2>")
    // 바로가기(목차)가 가리킬 자리
    .replace(/<h2>(\s*이런 분이)/, '<h2 id="who">$1')
    .replace(/<h2>(\s*이만큼)/, '<h2 id="amount">$1')
    .replace(/<h2>(\s*신청은)/, '<h2 id="apply">$1');
  // 문의처는 제목 카드(휴대폰)와 오른쪽 카드(넓은 화면)에 이미 있다 — 본문에서 한 번 더 보여주지 않는다
  if (hasContact) cleaned = cleaned.replace(/<h2>\s*궁금한 점은 여기로\s*<\/h2>\s*<p>[\s\S]*?<\/p>\s*/, "");
  const idx = cleaned.search(/<h2[^>]*>\s*신청은/);
  if (idx <= 0) return [cleaned, ""];
  return [cleaned.slice(0, idx), cleaned.slice(idx)];
}

interface PostData {
  /** programs.id — 찜하기용 (blog_posts 는 없음) */
  id?: string;
  제목: string;
  슬러그: string;
  카테고리: string;
  요약?: string;
  지원금액?: string;
  지원대상?: string;
  신청방법?: string;
  마감일?: string;
  /** programs.application_end — D-day 계산용 */
  신청마감일?: string;
  /** 공고 원문(출처 사이트) 주소 */
  공식URL?: string;
  /** 원문에 적힌 실제 신청 페이지 주소 — 있으면 신청 버튼은 여기로, 공고 원문은 보조 버튼 */
  신청URL?: string;
  신청방식: ApplyMode;
  메타설명?: string;
  본문_HTML?: string | null;
  가공본문: boolean; // MCP 2차 가공 HTML 여부
  발행일?: string;
  확인일?: string;
  시도?: string;
  시군구?: string;
  출처?: string;
  담당?: string;
  문의?: string;
  /** 상세 해설 — 체크리스트·서류·실수·비교·FAQ (lib/program-guide.ts) */
  해설?: ProgramGuide | null;
  /** 출처의 지원 유형 — 제목 꼬리말(금액/내용) 판단 */
  지원유형?: string;
  /** 자가진단·서류·함정·기준 변경의 재료 (programs row — 없으면 guide 로만 대체) */
  상세?: DetailSource;
  /** 마감 정리가 내린 글(status='expired') — 목록에는 없고 주소로만 들어올 수 있다. "마감" 안내를 띄운다 */
  마감?: boolean;
}

async function getPost(rawSlug: string): Promise<{ data: PostData; source: string } | null> {
  const slug = decodeURIComponent(rawSlug);

  // 1순위: blog_posts
  try {
    const post = await findPostBySlug(slug);
    if (post) {
      return {
        data: {
          제목: post.title ?? "",
          슬러그: post.slug ?? slug,
          카테고리: post.category ?? "",
          지원금액: post.amount ?? undefined,
          지원대상: post.target ?? undefined,
          공식URL: post.url ?? undefined,
          신청방식: "unknown",
          메타설명: post.meta_description ?? undefined,
          본문_HTML: post.content_html ?? null,
          가공본문: false,
          발행일: post.published_at ?? undefined,
        },
        source: "post",
      };
    }
  } catch (err) {
    console.error("[getPost] blog_posts 조회 실패:", err);
  }

  // 2순위: programs
  try {
    // 마감으로 내려간 글도 읽는다 — 주소는 살아 있고 "마감된 지원사업" 안내를 보여 준다 (유예 30일 뒤엔 행이 없어 404)
    const program = await findProgramForDetail(slug);
    if (!program) return null;
    const refined = !!program.summary || /program-summary/.test(program.content_html ?? "");
    return {
      data: {
        id: program.id,
        제목: program.name ?? "",
        슬러그: program.slug ?? slug,
        카테고리: program.category ?? "",
        요약: program.summary ?? undefined,
        지원금액: program.amount ?? undefined,
        지원대상: program.target ?? undefined,
        신청방법: program.apply_method ?? undefined,
        마감일: program.deadline ?? undefined,
        신청마감일: program.application_end ?? undefined,
        공식URL: program.url ?? undefined,
        신청URL: extractApplyUrl(program.apply_method, program.url) ?? undefined,
        신청방식: applyMode(program.apply_method),
        시도: program.region ?? undefined,
        시군구: program.district ?? undefined,
        메타설명: program.summary ?? undefined,
        본문_HTML: program.content_html
          ? refined ? program.content_html : extractBodyContent(program.content_html)
          : null,
        가공본문: refined,
        발행일: program.created_at ?? undefined,
        확인일: program.collected_at ?? program.source_updated_at ?? undefined,
        출처: program.source ? SOURCE_LABEL[program.source] ?? program.source : undefined,
        // "주택토지과" 처럼 부서만 보이지 않게 상위 기관을 앞에 붙인다 (구조화 데이터 provider 에도 그대로 쓴다)
        담당: agencyLabel(program.provider_name, program.managing_agency),
        문의: program.contact ?? undefined,
        해설: parseGuide(program.guide),
        지원유형: program.benefit_type ?? undefined,
        // migration 022 컬럼 + elig_* — 상세 페이지 위젯의 1순위 재료 (없으면 guide·target 으로 대체)
        상세: program,
        마감: isExpired(program.status),
      },
      source: "program",
    };
  } catch (err) {
    console.error("[getPost] programs 조회 실패:", err);
    return null;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const result = await getPost(slug);
  if (!result) return { title: "페이지를 찾을 수 없어요" };
  const { data, source } = result;
  const description = postDescription(data);
  const pageUrl = `${SITE_URL}/post/${encodeURIComponent(data.슬러그)}`;
  // 레이아웃 template 이 "| 복지알리미" 를 붙인다. 규칙은 lib/seo.ts
  const baseTitle = source === "program" ? programTitle(data.제목, data.확인일, data.지원유형) : data.제목;
  // 마감으로 내려간 글은 제목에도 표시한다 — 검색 결과에서 지난 공고를 새 공고로 오해하지 않게
  const title = data.마감 ? `(마감) ${baseTitle}` : baseTitle;
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "article",
      url: pageUrl,
      siteName: SITE_NAME,
      locale: "ko_KR",
      // 모든 글이 기본 이미지 — 글마다 그리던 /og 는 Worker 번들(약 750KB)이 커서 뺐다 (2026-11-25)
      images: [{ url: `${SITE_URL}/og-default.png`, width: 1200, height: 630, alt: data.제목 }],
    },
    twitter: { card: "summary_large_image", title, description },
    alternates: { canonical: pageUrl },
    // 마감으로 내려간 글 — 링크로는 열리지만 검색 결과에 지난 공고를 남기지 않는다 (유예 30일 뒤엔 404)
    ...(data.마감 && { robots: { index: false, follow: true } }),
  };
}

/** 검색 결과 설명 — 120~150자 완결 문장 (lib/seo.ts) */
function postDescription(post: PostData): string {
  return (
    programDescription({
      name: post.제목,
      summary: post.요약 || post.메타설명,
      category: post.카테고리,
      region: post.시도,
      district: post.시군구,
      amount: post.지원금액,
      deadline: post.마감일,
    }) || metaDescription(post.메타설명 || post.지원대상)
  );
}

/** 검색·AI 검색용 구조화 데이터 */
function jsonLd(post: PostData, source: string) {
  const pageUrl = `${SITE_URL}/post/${encodeURIComponent(post.슬러그)}`;
  const area = [post.시도, post.시군구].filter((v) => v && v !== "전국").join(" ") || "대한민국";
  const catPage = categoryPageByCategory(post.카테고리);
  const graph: Record<string, unknown>[] = [
    {
      "@type": source === "post" ? "Article" : "GovernmentService",
      "@id": `${pageUrl}#service`,
      name: post.제목,
      description: postDescription(post),
      url: pageUrl,
      ...(post.카테고리 && { serviceType: `${post.카테고리} 지원` }),
      areaServed: { "@type": "AdministrativeArea", name: area },
      ...(post.담당 && { provider: { "@type": "GovernmentOrganization", name: post.담당 } }),
      ...(post.지원대상 && { audience: { "@type": "Audience", audienceType: plainText(post.지원대상).slice(0, 300) } }),
      ...((post.신청URL || post.공식URL) && {
        availableChannel: { "@type": "ServiceChannel", serviceUrl: post.신청URL || post.공식URL, name: post.신청URL ? "신청 페이지" : "공식 안내 페이지" },
      }),
      ...(post.발행일 && { datePublished: post.발행일 }),
      ...(post.확인일 && { dateModified: post.확인일 }),
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "홈", item: SITE_URL },
        ...(catPage
          ? [{ "@type": "ListItem", position: 2, name: `${catPage.label} 지원사업`, item: `${SITE_URL}/category/${catPage.slug}` }]
          : []),
        { "@type": "ListItem", position: catPage ? 3 : 2, name: post.제목, item: pageUrl },
      ],
    },
  ];

  // 자주 묻는 질문 — 화면에 실제로 보이는 해설 FAQ(ProgramGuideSections)만 마크업한다.
  // 원문 필드로 자동 생성하던 FAQ 는 화면에 없어 구글 가이드(보이는 내용과 일치)에 어긋나 뺐다.
  const faq = post.해설?.faq ?? [];
  if (faq.length >= 2) {
    graph.push({
      "@type": "FAQPage",
      mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    });
  }
  return { "@context": "https://schema.org", "@graph": graph };
}

/** 출처 문의처 표기 정리 — "기획요금과/042-715-6083||동부사업소/042-715-6661" → "기획요금과 042-715-6083, 동부사업소 042-715-6661".
 *  번호가 없는 "주민센터/-" 는 이름만 남긴다. */
function contactText(raw: string): string {
  return plainText(raw)
    .split("||")
    .map((c) => c.trim().replace(/\/-?$/, "").replace(/\/(?=[\d(])/, " "))
    .filter(Boolean)
    .join(", ");
}

/** 분야별로 같이 보면 좋은 계산기 */
const RELATED_TOOLS: Record<string, { href: string; label: string }[]> = {
  육아: [{ href: "/calculator/parental-leave", label: "육아휴직 급여 계산기" }, { href: "/calculator/welfare", label: "복지 자격 진단" }],
  출산: [{ href: "/calculator/parental-leave", label: "육아휴직 급여 계산기" }, { href: "/calculator/welfare", label: "복지 자격 진단" }],
  청년: [{ href: "/calculator/unemployment", label: "실업급여 계산기" }, { href: "/calculator/apartment", label: "청약 가점 계산기" }, { href: "/calculator/welfare", label: "복지 자격 진단" }],
  주거: [{ href: "/calculator/apartment", label: "청약 가점 계산기" }, { href: "/calculator/welfare", label: "복지 자격 진단" }],
  창업: [{ href: "/calculator/health-insurance", label: "4대 보험료 계산기" }, { href: "/calculator/severance", label: "퇴직금 계산기" }],
  기타복지: [{ href: "/calculator/welfare", label: "복지 자격 진단" }, { href: "/calculator/health-insurance", label: "건강보험료 계산기" }],
};

/** 분야별 상황 가이드 — 외부 신청처로 나가기 전에 준비서류·순서로 이어 준다 */
const RELATED_GUIDE: Record<string, { href: string; label: string; note: string }> = {
  육아: { href: "/guide/childcare", label: "육아·돌봄 가구 패키지", note: "부모급여·보육료·육아휴직 순서" },
  출산: { href: "/guide/newlywed-pregnancy", label: "신혼·임신 준비 패키지", note: "출생신고 때 한 번에 신청하는 것" },
  청년: { href: "/guide/single-youth", label: "1인가구·청년 지원 패키지", note: "월세·자산형성·취업 지원" },
  주거: { href: "/guide/jeonse-home", label: "전세·내집마련 준비 패키지", note: "계약 전 확인부터 대출까지" },
  창업: { href: "/guide/after-quitting", label: "퇴사·구직 직후 패키지", note: "소득 공백에 쓸 수 있는 지원" },
  기타복지: { href: "/guide", label: "상황별 지원 가이드", note: "내 상황에 맞는 신청 순서 찾기" },
};

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const result = await getPost(slug);
  if (!result) notFound();

  const { data: post, source } = result;
  const color = CATEGORY_COLORS[post.카테고리] || "#64748b";
  const [relatedSameCategory, changes, sameRegion, community] = await Promise.all([
    listRelatedPrograms(post.카테고리, post.슬러그, 4),
    post.id ? listProgramChanges(post.id, 5) : Promise.resolve([]),
    post.시도 ? listSameRegionPrograms(post.시도, post.시군구, post.슬러그, 4) : Promise.resolve([]),
    // 회원 후기·질문 — 비로그인 판(최신 2건 전문 + 나머지 잠금)을 서버에서 그려 둔다.
    // 테이블이 없어도(025 실행 전) 빈 목록으로 떨어져 페이지는 그대로 뜬다.
    post.id
      ? listProgramPosts(post.id, { memberId: null }).catch(() => ({ items: [], lockedCount: 0, total: 0, reviewTotal: 0, ready: false }))
      : Promise.resolve(null),
  ]);
  // 같은 분야가 모자라면 마감 임박 순으로 채운다 — 상세 하단이 비어 한 페이지만 보고 나가지 않게
  const shown = [post.슬러그, ...sameRegion.map((r) => r.fields.슬러그), ...relatedSameCategory.map((r) => r.fields.슬러그)].filter(Boolean) as string[];
  const relatedPrograms = relatedSameCategory.length >= 2
    ? relatedSameCategory
    : [...relatedSameCategory, ...(await listFallbackPrograms(shown, 4 - relatedSameCategory.length).catch(() => []))];
  // 지역 표기 → 허브 링크 (시군구가 목록에 있으면 시군구 허브, 아니면 시도)
  const sidoKey = post.시도 ? normalizeSido(post.시도) : null; // 약칭 = URL 키 (lib/regions.ts)
  const sidoForUrl = sidoKey;
  const sigunguHub = sidoKey && post.시군구 ? sigunguListFor(sidoKey).find((s) => post.시군구 === s || post.시군구?.startsWith(`${s} `) || s.startsWith(post.시군구!)) : null;
  const regionHref = !sidoForUrl || sidoKey === "전국" ? null : sigunguHub ? `/region/${encodeURIComponent(sidoForUrl)}/${encodeURIComponent(sigunguHub)}` : `/region/${encodeURIComponent(sidoForUrl)}`;
  const catPage = categoryPageByCategory(post.카테고리);
  const tools = RELATED_TOOLS[post.카테고리] ?? RELATED_TOOLS.기타복지;
  const guideCard = RELATED_GUIDE[post.카테고리] ?? RELATED_GUIDE.기타복지;
  // 자가진단·서류 체크리스트·함정·전년 대비 기준 — DB 컬럼 → guide → 원문 순으로 채운다 (lib/detail-blocks.ts)
  const detail: DetailBlocks = resolveDetailBlocks(post.상세 ?? {}, post.해설);
  // 원문 속 '기준 중위소득 N%' 를 원화로, 본문에 나온 어려운 말은 공용 사전으로 풀이
  const medianPercents = extractMedianPercents(post.지원대상, post.요약, post.본문_HTML);
  const terms = findTerms([post.제목, post.요약, post.지원대상, post.지원금액, post.신청방법, post.본문_HTML].filter(Boolean).join(" "));
  const region = [post.시도, post.시군구].filter(Boolean).join(" ");
  // "2026-10-02 ~ 2026-11-20" → "10월 2일 ~ 11월 20일 · D-13" (lib/deadline.ts)
  const dl = deadlineDisplay(post.마감일, post.신청마감일);
  const dday = dl.days === null ? null : dl.dday;
  const deadline = dday ? `${dl.text} · ${dl.dday}` : dl.text;
  // 본문 속 맨글자 주소(gwwell.kr/…, 네이버 단축 주소)는 눌리게
  const [bodyA, bodyB] = post.가공본문 && post.본문_HTML ? splitRefinedHtml(post.본문_HTML, !!post.문의).map(linkifyHtml) as [string, string] : ["", ""];
  const legacyHtml = !post.가공본문 && post.본문_HTML ? linkifyHtml(post.본문_HTML) : null;

  // 신청 버튼 — 방문 전용인데 "공식 사이트에서 신청하기" 라고 쓰면 눌러도 공고문만 나온다
  // 마감된 글은 신청 페이지 대신 공고 원문으로 보낸다 (신청 페이지는 이미 닫혔거나 오류 화면이다)
  const primaryHref = (post.마감 ? post.공식URL : post.신청URL || post.공식URL) || null;
  const cta = ((): { lead: string; label: string } => {
    if (post.마감) return { lead: "신청 기간이 끝나 지금은 접수하지 않는 사업이에요. 다음 공고가 나오면 알림으로 알려 드릴게요.", label: "공고 원문 보기 →" };
    if (post.신청URL) return { lead: "원문에 적힌 신청 페이지로 바로 갈 수 있어요.", label: "신청 페이지로 가기 →" };
    switch (post.신청방식) {
      case "visit": return { lead: "이 지원은 직접 방문해서 신청해요. 접수처와 서류는 아래 원문에서 확인하세요.", label: "공고 원문 보기 →" };
      case "mixed": return { lead: "온라인으로도, 직접 방문해서도 신청할 수 있어요.", label: "공식 사이트에서 신청하기 →" };
      case "online": return { lead: "신청은 공식 사이트에서 할 수 있어요.", label: "공식 사이트에서 신청하기 →" };
      default: return { lead: "자세한 신청 방법은 공고 원문에서 확인할 수 있어요.", label: "공고 원문 보기 →" };
    }
  })();

  // 제목 카드·옆 칸은 밖으로 내보내지 않고 본문의 신청 안내로 내린다 — 외부 신청 버튼은 본문 끝과 휴대폰 하단 바뿐
  const applyAnchor = bodyB ? "#apply" : "#apply-cta";

  // 이 글에 실제로 있는 섹션만 (ProgramReviews 는 2년 넘은 후기를 숨기므로 후기는 개수만 본다)
  const g = post.해설;
  const toc = [
    post.가공본문 && /이런 분이/.test(bodyA) && { id: "who", label: "대상" },
    post.가공본문 && /이만큼/.test(bodyA) && { id: "amount", label: "금액" },
    bodyB && { id: "apply", label: "신청 방법" },
    g?.checklist && g.checklist.length >= 2 && { id: "check", label: "자격 확인" },
    detail.docs.length > 0 && { id: "doccheck", label: "서류" },
    detail.pitfalls.length > 0 && { id: "pitfalls", label: "함정" },
    detail.yearChanges.length > 0 && { id: "year-changes", label: "바뀐 기준" },
    g?.tips && { id: "tips", label: "신청 팁" },
    g?.faq && { id: "faq", label: "자주 묻는 질문" },
    community && community.total > 0 && { id: "community", label: "회원 후기" },
    g?.reviews?.length && { id: "reviews", label: "신청 후기" },
  ].filter(Boolean) as { id: string; label: string }[];

  const facts: { label: string; value: string; strong?: boolean }[] = [
    // 2차 가공 본문에는 '이만큼 받아요' 섹션이 같은 내용을 담고 있어 카드로 한 번 더 보여주지 않는다
    !post.가공본문 && post.지원금액 && { label: "지원 내용", value: plainText(post.지원금액), strong: true },
    { label: "신청 기간", value: dl.text }, // D-day 는 바로 위 배지에 있다
    region && { label: "지역", value: region },
    // 문의처가 부서 이름까지 담고 있으면 담당 칸은 같은 말의 반복이다
    post.담당 && !post.문의 && { label: "담당", value: post.담당 },
    post.문의 && { label: "문의", value: contactText(post.문의) }, // 휴대폰에서는 오른쪽 카드가 숨겨져 여기서만 보인다
  ].filter(Boolean) as { label: string; value: string; strong?: boolean }[];

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(post, source)) }} />
      <DetailFloatingNav />
      <div className="max-w-5xl mx-auto px-4 py-8">
        <BackButton />

        {/* 경로 */}
        <nav aria-label="현재 위치" className="mt-3 text-xs text-[var(--text-subtle)] [&_a]:py-3.5">
          <Link href="/" className="hover:text-[var(--accent-dark)]">홈</Link>
          {post.카테고리 && (
            <>
              <span className="mx-1.5">›</span>
              <Link href={catPage ? `/category/${catPage.slug}` : `/?cat=${encodeURIComponent(post.카테고리)}&all=1`} className="hover:text-[var(--accent-dark)]">
                {categoryLabel(post.카테고리)} 지원사업
              </Link>
            </>
          )}
        </nav>

        <div className="flex flex-col lg:flex-row gap-6 mt-4">
          {/* ── 본문 ── */}
          <article className="flex-1 min-w-0 space-y-4">
            {/* 마감 정리가 내린 글(소프트 딜리트) — 목록·검색에서는 빠졌고 주소로만 들어온 사람에게 이유와 대안을 준다 */}
            {post.마감 && (
              <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] p-4 sm:p-5">
                <p className="text-[15px] font-bold text-[var(--text)]">마감된 지원사업입니다</p>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
                  신청 기간이 끝나 목록과 검색에서 내려갔어요. 내용은 참고용으로 남겨 두었으니,
                  지금 신청할 수 있는 비슷한 지원은 아래 ‘이런 지원사업도 있어요’에서 확인해 보세요.
                </p>
                {deadline && (
                  <p className="mt-1.5 text-[13px] text-[var(--text-subtle)]">신청 기간: {deadline}</p>
                )}
              </div>
            )}
            <header id="post-header" className="bg-white rounded-2xl p-6 sm:p-8 border border-[var(--border)] shadow-xs">
              <div className="flex flex-wrap items-center gap-2 mb-3">
                {dday && (
                  <span className={`text-xs font-extrabold px-2.5 py-1 rounded-full ${dl.closed ? "bg-stone-100 text-stone-500" : dl.days !== null && dl.days <= 7 ? "bg-[var(--danger-soft)] text-[var(--danger)] border border-[var(--danger-border)]" : "bg-[var(--bg)] text-[var(--text)] border border-[var(--border)]"}`}>
                    {dday}
                  </span>
                )}
                {post.카테고리 && (
                  <span
                    className="text-xs font-semibold px-2.5 py-1 rounded-full"
                    style={{ backgroundColor: `${color}15`, color, border: `1px solid ${color}30` }}
                  >
                    {categoryLabel(post.카테고리)}
                  </span>
                )}
                {/* 회원 후기가 쌓였으면 제목 바로 위에서 보여 준다 — 눌러서 아래 후기 칸으로 내려간다 */}
                {community && (community.reviewTotal ?? 0) > 0 && (
                  <a
                    href="#community"
                    className="text-xs font-semibold px-2.5 py-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-dark)] hover:brightness-95"
                    aria-label={`회원 후기·꿀팁 ${community.reviewTotal}건 — 후기 칸으로 이동`}
                  >
                    회원 후기 {community.reviewTotal}
                  </a>
                )}
                {region && (regionHref ? (
                  <Link href={regionHref} className="text-xs text-[var(--text-subtle)] underline-offset-2 hover:text-[var(--accent-dark)] hover:underline">
                    {region} 지원사업 보기 →
                  </Link>
                ) : (
                  <span className="text-xs text-[var(--text-subtle)]">{region}</span>
                ))}
              </div>
              <h1 className="text-2xl sm:text-[28px] font-bold leading-snug text-[var(--text)]" style={{ letterSpacing: "-0.02em" }}>
                {post.제목}
              </h1>
              {post.요약 && (
                <p className="mt-3 text-base sm:text-lg leading-relaxed text-[var(--text-muted)]">{plainText(post.요약)}</p>
              )}

              {/* 핵심 요약 — 한눈에 보는 정보 */}
              {/* 카드 안에 카드를 또 넣지 않는다 — 이름·값을 한 줄씩, 선으로만 나눈다 */}
              <dl className="mt-5 divide-y divide-[var(--border)] border-y border-[var(--border)]">
                {facts.map((f) => (
                  <div key={f.label} className="flex gap-4 py-2.5">
                    <dt className="w-16 shrink-0 text-[14px] text-[var(--text-subtle)] pt-px">{f.label}</dt>
                    <dd className={`min-w-0 text-sm leading-relaxed ${f.strong ? "font-semibold" : "text-[var(--text)]"}`} style={f.strong ? { color } : undefined}>
                      <span className="line-clamp-3">{f.value}</span>
                    </dd>
                  </div>
                ))}
              </dl>

              {(post.출처 || post.확인일) && (
                <p className="mt-4 text-xs text-[var(--text-subtle)]">
                  {post.출처 && <>출처: {post.출처}</>}
                  {post.출처 && post.확인일 && " · "}
                  {post.확인일 && <>정보 확인일: {post.확인일.slice(0, 10)}</>}
                </p>
              )}

              {/* 공유 + 휴대폰 신청·찜 (넓은 화면은 오른쪽 카드가 맡는다) */}
              <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <ShareButtons title={post.제목} text={post.요약 ? plainText(post.요약) : undefined} url={`${SITE_URL}/post/${encodeURIComponent(post.슬러그)}`} slug={post.슬러그} />
                {(primaryHref || post.id) && (
                  <div className="flex items-center gap-2 lg:hidden">
                    {post.id && <BookmarkButton programId={post.id} name={post.제목} size="sm" />}
                    {primaryHref && (
                      <a href={applyAnchor} className="inline-flex items-center justify-center rounded-xl border px-4 py-2.5 text-sm font-semibold min-h-[44px]" style={{ color, borderColor: `${color}55` }}>
                        신청 방법 보기 ↓
                      </a>
                    )}
                  </div>
                )}
              </div>
            </header>

            {post.해설?.quick && <GuideQuick quick={post.해설.quick} color={color} />}

            {/* 바로가기 — 휴대폰에서 9,000px 넘는 글이라 후기·FAQ 까지 한 번에 내려갈 길을 준다 */}
            {toc.length >= 3 && (
              <nav aria-label="이 글에서 바로가기" className="flex flex-wrap gap-2">
                {toc.map((t) => (
                  <a key={t.id} href={`#${t.id}`} className="rounded-full border border-[var(--border)] bg-white inline-flex min-h-[44px] items-center px-3.5 text-[14px] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]">
                    {t.label}
                  </a>
                ))}
              </nav>
            )}

            {/* 휴대폰: 용어 풀이(접힘)와 후기 미리보기를 글 위쪽에 — 넓은 화면은 오른쪽 카드 아래에 있다 */}
            <div className="space-y-3 lg:hidden">
              <GlossaryBox terms={terms} variant="fold" />
              {post.해설?.reviews && <ReviewTeaser reviews={post.해설.reviews} />}
            </div>

            {/* 상단 광고 — '한눈에 보기' 를 읽은 지점. 첫 화면은 콘텐츠로 시작하므로 제목 카드 위에는 두지 않는다 */}
            <AdGate surface="in-article" slot="post-top" className="ad-banner-wrap" />

            {!post.가공본문 && !post.요약 && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2.5 text-[13.5px] text-[var(--text-muted)]">
                <span className="font-semibold text-[var(--text)]">정부 원문 그대로 보여 드려요</span>
                <span>쉬운 말 정리와 해설은 준비 중이에요.</span>
                {post.공식URL && (
                  <a href={post.공식URL} target="_blank" rel="noopener noreferrer" className="ml-auto underline underline-offset-2 text-[var(--accent-dark)]">
                    원문 보기 ↗
                  </a>
                )}
              </div>
            )}

            {post.가공본문 && post.본문_HTML ? (
              <div className="prose prose-lg max-w-none rounded-2xl p-6 sm:p-8 bg-white border border-[var(--border)] shadow-xs prose-h2:text-lg prose-h2:mt-8 prose-h2:mb-3 first:prose-h2:mt-0">
                <div dangerouslySetInnerHTML={{ __html: bodyA }} />
                {/* 본문 광고 1개 — '신청은 이렇게' 섹션이 있으면 그 앞, 없으면 본문 끝 (어느 쪽이든 항상 1개) */}
                <div className="not-prose -mx-6 sm:-mx-8">
                  <AdGate surface="in-article" slot="post-mid" className="ad-banner-wrap" />
                </div>
                {bodyB && <div dangerouslySetInnerHTML={{ __html: bodyB }} />}
              </div>
            ) : post.본문_HTML ? (
              <>
                <div
                  className="prose prose-lg max-w-none rounded-2xl p-6 bg-white border border-[var(--border)] shadow-xs"
                  dangerouslySetInnerHTML={{ __html: legacyHtml ?? "" }}
                />
                <AdGate surface="in-article" slot="post-mid" className="ad-banner-wrap" />
              </>
            ) : (
              <div className="bg-white rounded-2xl p-6 space-y-5 border border-[var(--border)] shadow-xs">
                {post.지원대상 && (
                  <section>
                    <h2 className="flex items-center gap-2 font-semibold text-[var(--text)] text-base mb-3">
                      <span className="w-0.5 h-4 rounded-full inline-block" style={{ backgroundColor: color }} />
                      이런 분이 받을 수 있어요
                    </h2>
                    <div className="rounded-xl p-4 text-sm text-[var(--text-muted)] leading-relaxed whitespace-pre-line bg-[var(--bg)] border border-[var(--border)]">
                      {post.지원대상}
                    </div>
                  </section>
                )}

                <AdGate surface="in-article" slot="post-mid" className="ad-banner-wrap" />

                {post.신청방법 && (
                  <section>
                    <h2 className="flex items-center gap-2 font-semibold text-[var(--text)] text-base mb-3">
                      <span className="w-0.5 h-4 rounded-full inline-block" style={{ backgroundColor: color }} />
                      신청은 이렇게 해요
                    </h2>
                    <div className="space-y-2">
                      {post.신청방법.split(/\n|(?=\d+\.)/).filter((s) => s.trim()).map((step, i) => (
                        <div key={i} className="flex items-start gap-3 rounded-xl p-3 bg-[var(--bg)] border border-[var(--border)]">
                          <span
                            className="flex-shrink-0 w-5 h-5 rounded-full text-white text-xs font-bold flex items-center justify-center mt-0.5"
                            style={{ backgroundColor: color }}
                          >
                            {i + 1}
                          </span>
                          <p className="text-sm text-[var(--text-muted)] leading-relaxed [&_a]:underline [&_a]:underline-offset-2" dangerouslySetInnerHTML={{ __html: linkifyHtml(plainText(step.replace(/^\d+\.\s*/, "").trim())) }} />
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}

            <MedianIncomeBox percents={medianPercents} color={color} />

            {/* 해설(guide)이 아직 없는 글 — 서류·함정·기준 변경은 원문에서 뽑은 값만으로도 보여 준다 */}
            {!post.해설 && (detail.pitfalls.length > 0 || detail.docs.length > 0 || detail.yearChanges.length > 0) && (
              <div className="space-y-4">
                <PitfallsBlock pitfalls={detail.pitfalls} source={detail.pitfallsSource} color={color} />
                <YearChangesBlock changes={detail.yearChanges} color={color} />
                {detail.docs.length > 0 && <DocChecklist docs={detail.docs} slug={post.슬러그} />}
              </div>
            )}

            {post.해설 && (
              <ProgramGuideSections guide={post.해설} color={color} name={post.제목} detail={detail} slug={post.슬러그} />
            )}

            {/* 세 번째 광고 — 해설(FAQ)을 다 읽은 자리. 예전에는 글 맨 끝(휴대폰에서 82% 지점)이라 거의 보이지 않았고,
                두 번째 광고와 4,900px 떨어져 있었다. 개수는 그대로 3개, 신청 버튼과는 떨어져 있다 */}
            <AdGate surface="in-article" slot="post-bottom" className="ad-banner-wrap" />

            {/* 회원이 직접 남긴 후기·꿀팁 & 질문 — 공식 정보·해설을 읽은 자리에서 이어진다.
                비로그인은 최신 2건만 전문, 나머지는 로그인 안내(본문은 서버가 보내지 않는다) */}
            {post.id && community && (
              <CommunityProgramReviews programId={post.id} programName={post.제목} initial={community} />
            )}

            {/* 경험 정보 — 공식 사실·해설 바로 아래에 따로. '놓치기 쉬운 점'·FAQ 를 읽은 흐름에서 이어진다 */}
            {post.해설?.reviews && <ProgramReviews reviews={post.해설.reviews} name={post.제목} />}

            <ProgramChanges changes={changes} />

            {/* 신청 전에 같이 보면 좋아요 — 공식 신청 링크보다 먼저.
                외부로 나가기 전에 계산기·상황 가이드·내 조건(/me)을 거치게 한다. 이 자리에는 광고를 두지 않는다(버튼 인접 금지). */}
            <section className="rounded-2xl border border-[var(--border)] bg-white p-6 shadow-xs">
              <h2 className="text-base font-semibold text-[var(--text)]">신청 전에 같이 보면 좋아요</h2>
              <p className="mt-1 text-[13.5px] text-[var(--text-subtle)]">공식 사이트로 넘어가기 전에, 금액과 내 조건을 먼저 확인해 보세요.</p>
              <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {tools.slice(0, 2).map((t) => (
                  <Link
                    key={t.href}
                    href={t.href}
                    className="group rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 transition-colors hover:border-[var(--border-strong)]"
                  >
                    <span className="block text-[13px] font-semibold text-[var(--text-subtle)]">예상 금액 계산</span>
                    <span className="mt-0.5 flex items-center justify-between gap-2 text-[14.5px] font-semibold text-[var(--text)]">
                      {t.label}
                      <span aria-hidden="true" className="text-[var(--text-subtle)] transition-transform group-hover:translate-x-0.5">→</span>
                    </span>
                  </Link>
                ))}
                <Link
                  href={guideCard.href}
                  className="group rounded-xl border p-4 transition-colors hover:border-[var(--border-strong)]"
                  style={{ borderColor: `${color}40`, backgroundColor: `${color}0d` }}
                >
                  <span className="block text-[13px] font-semibold" style={{ color }}>신청 순서</span>
                  <span className="mt-0.5 flex items-center justify-between gap-2 text-[14.5px] font-semibold text-[var(--text)]">
                    {guideCard.label}
                    <span aria-hidden="true" style={{ color }} className="transition-transform group-hover:translate-x-0.5">→</span>
                  </span>
                  <span className="mt-0.5 block text-[13px] text-[var(--text-subtle)]">{guideCard.note}</span>
                </Link>
                <Link
                  href="/me"
                  className="group rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 transition-colors hover:border-[var(--border-strong)]"
                >
                  <span className="block text-[13px] font-semibold text-[var(--text-subtle)]">내 조건</span>
                  <span className="mt-0.5 flex items-center justify-between gap-2 text-[14.5px] font-semibold text-[var(--text)]">
                    맞춤 지원 확인
                    <span aria-hidden="true" className="text-[var(--text-subtle)] transition-transform group-hover:translate-x-0.5">→</span>
                  </span>
                  <span className="mt-0.5 block text-[13px] text-[var(--text-subtle)]">지역·가구·소득 저장하고 한 번에 보기</span>
                </Link>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {tools.slice(2).map((t) => (
                  <Link
                    key={t.href}
                    href={t.href}
                    className="rounded-full border border-[var(--border)] bg-[var(--bg)] inline-flex min-h-[44px] items-center px-3.5 text-[14px] text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text)]"
                  >
                    {t.label} →
                  </Link>
                ))}
                {catPage && (
                  <Link
                    href={`/category/${catPage.slug}`}
                    className="rounded-full border inline-flex min-h-[44px] items-center px-3.5 text-[14px] font-medium"
                    style={{ color, borderColor: `${color}40`, backgroundColor: `${color}0d` }}
                  >
                    {catPage.label} 지원 전체 보기 →
                  </Link>
                )}
              </div>
            </section>

            {primaryHref && (
              <div id="apply-cta" className="rounded-2xl p-6 text-center bg-white border border-[var(--border)] shadow-xs" style={{ borderTop: `3px solid ${color}` }}>
                <p className="text-sm text-[var(--text-muted)] mb-3">{cta.lead}</p>
                {dday && <p className={`text-xs font-bold mb-3 ${dl.closed ? "text-stone-500" : "text-[var(--danger)]"}`}>{dl.text} · {dl.dday}</p>}
                <TrackedLink event="official_click" params={{ slug: post.슬러그, place: "body" }}
                  href={primaryHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block px-8 py-3 rounded-xl text-white font-semibold hover:opacity-90 transition-opacity shadow-xs"
                  style={{ backgroundColor: color }}
                >
                  {cta.label}
                </TrackedLink>
                {post.신청URL && post.공식URL && (
                  <p className="mt-3 text-xs text-[var(--text-subtle)]">
                    <a href={post.공식URL} target="_blank" rel="noopener noreferrer" className="py-3 underline underline-offset-2 hover:text-[var(--text)]">공고 원문 보기 ↗</a>
                  </p>
                )}
                {post.id && (
                  <div className="mx-auto mt-3 max-w-[280px]">
                    <BookmarkButton programId={post.id} name={post.제목} size="lg" />
                  </div>
                )}
              </div>
            )}

            {sameRegion.length > 0 && (
              <section className="mt-8">
                <h2 className="text-base font-bold text-[var(--text)] mb-4 flex items-center gap-2">
                  <span className="w-1 h-4 rounded-full inline-block" style={{ backgroundColor: color }} />
                  {region}에서 받을 수 있는 다른 지원
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {sameRegion.map((rec) => (
                    <ProgramCard key={rec.id} data={rec as Parameters<typeof ProgramCard>[0]["data"]} />
                  ))}
                </div>
                {regionHref && (
                  <div className="mt-4 text-center">
                    <Link href={regionHref} className="inline-flex items-center gap-1.5 text-sm font-medium px-4 py-2 rounded-xl border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]">
                      {region} 지원사업 전체 보기 →
                    </Link>
                  </div>
                )}
              </section>
            )}

            {relatedPrograms.length > 0 && (
              <section className="mt-8">
                <h2 className="text-base font-bold text-[var(--text)] mb-4 flex items-center gap-2">
                  <span className="w-1 h-4 rounded-full inline-block" style={{ backgroundColor: color }} />
                  이런 지원사업도 있어요
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {relatedPrograms.map((rec) => (
                    <ProgramCard key={rec.id} data={rec as Parameters<typeof ProgramCard>[0]["data"]} />
                  ))}
                </div>
                {post.카테고리 && (
                  <div className="mt-4 text-center">
                    <Link
                      href={categoryPageByCategory(post.카테고리) ? `/category/${categoryPageByCategory(post.카테고리)!.slug}` : `/?cat=${encodeURIComponent(post.카테고리)}&all=1`}
                      className="inline-flex items-center gap-1.5 text-sm font-medium px-4 py-2 rounded-xl border transition-colors"
                      style={{ color, borderColor: `${color}30`, backgroundColor: `${color}08` }}
                    >
                      {categoryLabel(post.카테고리)} 지원사업 전체 보기 →
                    </Link>
                  </div>
                )}
              </section>
            )}

            <AlertCta topic={catPage ? catPage.label : "비슷한"} />
            {!post.마감 && (
              <StickyApplyBar href={primaryHref} label={cta.label} dday={dday} programId={post.id} name={post.제목} slug={post.슬러그} color={color} />
            )}
          </article>

          {/* ── 오른쪽: 마감·찜 요약 카드 (광고 없음, 외부 링크 없음) ── */}
          <aside className="lg:w-64 space-y-4 sidebar-sticky self-start hidden lg:block max-h-[calc(100vh-92px)] overflow-y-auto">
            <div className="bg-white rounded-2xl p-5 border border-[var(--border)] shadow-xs" style={{ borderTop: `3px solid ${color}` }}>
              <p className="text-xs text-[var(--text-subtle)] mb-1">신청 기간</p>
              <p className={`text-sm font-semibold mb-4 ${dday ? (dl.closed ? "text-stone-500" : "text-[var(--danger)]") : "text-[var(--accent-dark)]"}`}>
                {deadline}
              </p>
              {post.id && <BookmarkButton programId={post.id} name={post.제목} size="lg" />}
              {primaryHref && (
                <a href={applyAnchor} className="mt-3 block text-center text-[14px] font-medium underline underline-offset-2" style={{ color }}>
                  신청 방법 보기 ↓
                </a>
              )}
            </div>
            {/* 글을 읽는 동안 옆에서 같이 보이게 — 스크롤해도 따라온다 */}
            {post.해설?.reviews && <ReviewTeaser reviews={post.해설.reviews} />}
            <GlossaryBox terms={terms} variant="side" />
          </aside>
        </div>
      </div>
    </div>
  );
}
