import { Breadcrumbs, BreadcrumbItem } from "@astryxdesign/core/Breadcrumbs";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { cache } from "react";
import { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import AdGate from "@/components/AdGate";
import BackButton from "@/components/BackButton";
import { reviewIndexByProgram } from "@/lib/community";
import { reviewHrefs } from "@/lib/review-key";
import { PUBLIC_REVALIDATE } from "@/lib/supabase";
import DetailPrograms, { DetailChanges, ExpiredNearby } from "@/components/DetailRelated";
import DetailSimilarLinks from "@/components/DetailSimilarLinks";
import { findPostBySlug, findProgramForDetail, isExpired, listSameCategoryLinks, listSitemapPrograms } from "@/lib/db";
import { normalizeSido } from "@/lib/regions";
import { sigunguListFor } from "@/lib/sigungu";
import { CATEGORY_COLORS, categoryLabel } from "@/lib/constants";
import { SITE_NAME, SITE_URL, categoryPageByCategory, metaDescription, plainText } from "@/lib/site";
import { agencyLabel, sourceLabel } from "@/lib/program-contact";
import { programDescription, programTitle } from "@/lib/seo";
import { promoteAmountUnitNote } from "@/lib/refined-html";
import { parseGuide, recentReviews, type ProgramGuide } from "@/lib/program-guide";
import ProgramGuideSections, { GuideQuick } from "@/components/ProgramGuideSections";
import AlertCta from "@/components/AlertCta";
import TrackedLink from "@/components/TrackedLink";
import MedianIncomeBox from "@/components/MedianIncomeBox";
import GlossaryBox from "@/components/GlossaryBox";
import ProgramReviews, { ReviewTeaser } from "@/components/ProgramReviews";
import CommunityProgramReviews from "@/components/CommunityProgramReviews";
import { extractMedianPercents } from "@/lib/median-threshold";
import { findTerms } from "@/lib/glossary";
import BookmarkButton from "@/components/BookmarkButton";
import ShareButtons from "@/components/ShareButtons";
import { deadlineDisplay, deadlineEnd } from "@/lib/deadline";
import { staleYearNotice } from "@/lib/stale-year";
import { isoDateTime } from "@/lib/schema-dates";
import AddToCalendar from "@/components/AddToCalendar";
import CompareHubLink from "@/components/CompareHubLink";
import { applyMode, extractApplyUrl, linkifyHtml, stripSourceLinks, type ApplyMode, type SourceLink } from "@/lib/apply";
import { resolveDetailBlocks, type DetailBlocks, type DetailSource } from "@/lib/detail-blocks";
import DocChecklist from "@/components/DocChecklist";
import RelatedForms from "@/components/RelatedForms";
import PitfallsBlock from "@/components/PitfallsBlock";
import YearChangesBlock from "@/components/YearChangesBlock";
import FloatingNav from "@/components/FloatingNav";
import { MoaCrossLink } from "@/components/MoaSeries";
import TrustBox from "@/components/TrustBox";
import ContactLines from "@/components/ContactLines";
import { recommendCalculators } from "@/lib/calc-recommend";
import { canShowPostTopAd } from "@/lib/ad-policy";

// 배포 때 만든 HTML 을 그대로 쓴다. 2026-11-25 에는 300초 → 30분으로 늘려 재생성 부하를 줄였지만
// (142건을 한 번씩 방문시킨 뒤 12분에 121건이 HIT 로 돌아왔다) 그것으로는 아래 문제가 남았다.
//
// 2026-12-03: 그 30분 갱신도 껐다.
// 5분·30분 갱신이던 때 이 화면이 간헐 500 이었다 — 캐시가 지난 뒤의 재생성이 Workers 무료 CPU
// 10ms 를 넘겨 죽으면 Next 의 요청 간 중복제거 프로미스가 끝나지 않은 채 남고, 다음 요청이
// 그걸 기다리다 500("This promise was created by a request that has since ended")이 됐다.
// 내용 갱신은 매일 06:10 수집 뒤 재배포로 하고, 목록·후기는 화면이 /api 로 받아 덮는다.
// 경위·되돌리는 법: docs/isr-cache.md
// 배포에 없는 새 글은 dynamicParams(기본 true)로 첫 요청 때 그리고, 그 뒤로는 배포까지 그대로 쓴다.
export const revalidate = false;

/**
 * 빌드할 때 공개 글의 페이지를 **미리 다 그려** R2 ISR 캐시에 넣어 둔다.
 *
 * 2026-11-25 이전에는 빈 배열이라, 배포 뒤 각 상세 주소의 첫 요청이 그 자리에서 서버 렌더를 했다.
 * 그 렌더(본문 HTML 가공 + React 렌더)가 Workers 무료 플랜 CPU 10ms 를 넘겨 간헐 503(1102)/500 이 났다
 * (미국 엣지에서 142개 중 73건 실패). 만들어 둔 페이지는 캐시에서 바로 나가서 렌더를 하지 않는다.
 * 배포에 없는 새 글은 dynamicParams(기본 true)로 첫 요청 때 그리고, 이후 revalidate 로 갱신된다.
 *
 * 2026-12-20: 앞 400건만 그리던 상한을 걷었다. 공개 글이 810건으로 늘어 절반이 배포에서 빠졌고,
 * 그 글들은 배포가 나갈 때마다(하루 3~4번) 크롤러의 첫 요청에서 Worker 가 다시 그렸다 — Supabase 로그
 * 24시간: Worker 가 상세 424건을 요청 중에 렌더(588회), 빌드는 정확히 400건. 12-19 Cloudflare 'CPU 한도
 * 100+회 초과' 알림의 남은 원인이다. 빌드가 더 읽는 양은 배포당 약 410행 × 7KB 로 작다.
 * MAX_PRERENDER 는 글이 폭증했을 때 빌드 시간이 끝없이 늘지 않게 하는 안전 상한일 뿐이다.
 */
const MAX_PRERENDER = 3000;
export async function generateStaticParams() {
  // 빌드 때 DB 를 못 읽어도 배포는 되어야 한다 — 그때는 지금처럼 첫 요청이 그린다
  const rows = await listSitemapPrograms().catch(() => []);
  return rows.filter((p) => !!p.slug).slice(0, MAX_PRERENDER).map((p) => ({ slug: p.slug }));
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
  // 원문에 금액 단위가 빠진 글 — 목록 끝의 안내를 금액 섹션 맨 위로 올린다(첫 숫자 전에 단서)
  cleaned = promoteAmountUnitNote(cleaned);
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

// generateMetadata 와 페이지 본문이 같은 요청에서 두 번 부른다 — cache 로 한 번만 읽고 한 번만 가공한다.
// (guide JSON 파싱·정리가 큰 글에서는 이 중복이 그대로 CPU 로 잡혔다)
const getPost = cache(async (rawSlug: string): Promise<{ data: PostData; source: string } | null> => {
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
        출처: sourceLabel(program.source),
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
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const result = await getPost(slug);
  if (!result) return { title: "페이지를 찾을 수 없어요" };
  const { data, source } = result;
  const description = postDescription(data);
  const pageUrl = `${SITE_URL}/post/${encodeURIComponent(data.슬러그)}`;
  // 레이아웃 template 이 "| 복지모아" 를 붙인다. 규칙은 lib/seo.ts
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
  // 신청 마감 — AI 에이전트·검색이 본문을 읽지 않고도 "지금 신청할 수 있나"를 알게 한다(2026-12-07)
  const end = deadlineEnd(post.신청마감일, post.마감일);
  // 날짜는 시간대까지 붙은 ISO 8601 로만 내보낸다 (lib/schema-dates.ts — 2026-12-11 서치콘솔 datetime 경고)
  const published = isoDateTime(post.발행일);
  // 확인일(collected_at·source_updated_at)이 없거나 발행일보다 앞서면 발행일을 수정일로 쓴다
  // — 구글은 dateModified 가 datePublished 이후여야 한다고 본다
  const checked = isoDateTime(post.확인일);
  const modified = checked && published && Date.parse(checked) < Date.parse(published) ? published : checked ?? published;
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
      ...(published && { datePublished: published }),
      ...(modified && { dateModified: modified }),
      ...(end && { validThrough: isoDateTime(`${end}T23:59:59+09:00`) }),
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
  // 하단의 "같은 지역"·"이런 지원사업도" 카드와 원문 변경 이력, 회원 후기 글 목록은
  // 브라우저가 /api/post/related · /api/community/posts 로 받아 그린다 (DetailPrograms · DetailChanges).
  // 서버는 제목 위 "회원 후기 N" 배지에 쓸 개수와, 아래 "직접 신청해 본 사람들 이야기" 카드가 갈 게시판 글
  // 주소를 **한 번의 조회**로 얻는다(lib/community.ts reviewIndexByProgram). 예전에는 개수만 셌는데,
  // 후기 카드도 카드 전체를 눌러 그 글로 가게 하려면 글 id 가 필요해졌다 — 조회를 하나 더 붙이면
  // ISR 재생성마다 CPU 가 늘어나(무료 10ms) 같은 조회에서 함께 받는다.
  // 이 개수는 후기 글이라 기본이 5분 캐시(REVIEW_REVALIDATE)지만, 여기서 그 값을 쓰면 아래 revalidate=1800
  // 페이지 캐시가 fetch TTL 쪽(5분)으로 깎인다(PR #74 에서 고친 문제). 상세 본문은 PUBLIC_REVALIDATE 로 센다 —
  // 배지 숫자가 최대 30분 낡는 것보다 상세 30분 캐시가 풀리는 쪽이 훨씬 비싸다.
  const programId = post.id;
  // 같은 분야 다른 지원 몇 건 — 아래 "{분야} 분야 다른 지원사업" 제목 링크를 **서버 HTML** 에 그리는 재료
  // (2026-12-12). 카드 칸(DetailPrograms)은 예전처럼 브라우저가 채우고, 여기서는 가벼운 조회 한 번만 더한다.
  const [reviewIndex, similarLinks] = await Promise.all([
    programId
      ? reviewIndexByProgram(programId, { revalidate: PUBLIC_REVALIDATE }).catch(() => ({ memberTotal: 0, webIdByKey: {} }))
      : Promise.resolve({ memberTotal: 0, webIdByKey: {} }),
    post.카테고리 && post.슬러그
      ? listSameCategoryLinks(post.카테고리, post.슬러그, 6).catch(() => [])
      : Promise.resolve([]),
  ]);
  // 배지는 배지가 가리키는 칸(회원 후기)의 글만 센다 — 웹 후기는 바로 아래 이야기 칸에 따로 나온다
  const reviewTotal = reviewIndex.memberTotal;
  // 웹 후기 카드 → 그 후기가 올라간 게시판 글. 키가 맞는 후기만 링크가 생긴다
  const webReviewHrefs = post.해설?.reviews ? reviewHrefs(post.해설.reviews, reviewIndex.webIdByKey) : undefined;
  // 지역 표기 → 허브 링크 (시군구가 목록에 있으면 시군구 허브, 아니면 시도)
  const sidoKey = post.시도 ? normalizeSido(post.시도) : null; // 약칭 = URL 키 (lib/regions.ts)
  const sidoForUrl = sidoKey;
  const sigunguHub = sidoKey && post.시군구 ? sigunguListFor(sidoKey).find((s) => post.시군구 === s || post.시군구?.startsWith(`${s} `) || s.startsWith(post.시군구!)) : null;
  const regionHref = !sidoForUrl || sidoKey === "전국" ? null : sigunguHub ? `/region/${encodeURIComponent(sidoForUrl)}/${encodeURIComponent(sigunguHub)}` : `/region/${encodeURIComponent(sidoForUrl)}`;
  const catPage = categoryPageByCategory(post.카테고리);
  // 계산기는 분야 고정 매핑이 아니라 **글 내용으로** 고른다 (lib/calc-recommend.ts) —
  // 분야만 보던 때는 청년통장에 실업급여·청약, 착한기업에 4대 보험료·퇴직금이 붙었다(2026-12-09).
  // eligibility.requires(business·startup)도 넘긴다 — 사업자·법인 대상 공고에 개인 자격 계산기가 붙지 않게 (2026-12-20)
  const eligRequires = Array.isArray(post.상세?.elig_requires)
    ? (post.상세.elig_requires.filter((v): v is string => typeof v === "string"))
    : undefined;
  const tools = recommendCalculators({
    title: post.제목,
    summary: post.요약,
    target: post.지원대상,
    amount: post.지원금액,
    category: post.카테고리,
    eligRequires,
  });
  const guideCard = RELATED_GUIDE[post.카테고리] ?? RELATED_GUIDE.기타복지;
  // 자가진단·서류 체크리스트·함정·전년 대비 기준 — DB 컬럼 → guide → 원문 순으로 채운다 (lib/detail-blocks.ts)
  const detail: DetailBlocks = resolveDetailBlocks(post.상세 ?? {}, post.해설);
  // 원문 속 '기준 중위소득 N%' 를 원화로, 본문에 나온 어려운 말은 공용 사전으로 풀이
  const medianPercents = extractMedianPercents(post.지원대상, post.요약, post.본문_HTML);
  const terms = findTerms([post.제목, post.요약, post.지원대상, post.지원금액, post.신청방법, post.본문_HTML].filter(Boolean).join(" "));
  const region = [post.시도, post.시군구].filter(Boolean).join(" ");
  // "2026-10-02 ~ 2026-11-20" → "10월 2일 ~ 11월 20일 · D-13" (lib/deadline.ts)
  // 마감일이 없고 '언제 = 출산일로부터 1년 이내' 같은 상대 기한만 있는 제도는 그 조건을 신청 기간으로 보여 준다
  // (2026-12-11 점검: 같은 화면에서 '상시 신청 가능' 과 '출산일로부터 1년 이내' 가 모순)
  const dl = deadlineDisplay(post.마감일, post.신청마감일, new Date(), post.해설?.quick?.when);
  const dday = dl.days === null ? null : dl.dday;
  // 신청 기간·금액 기준에 작년·재작년 연도가 남은 글 — 제목 위 '원문에서 올해 기준 확인 필요' 배지 (2027-01-02)
  const yearCheck = staleYearNotice({
    deadline: post.마감일,
    amount: post.지원금액,
    quickWhen: post.해설?.quick?.when,
    quickAmount: post.해설?.quick?.amount,
    expired: post.마감,
  });
  // 캘린더에 저장할 마감일 — 상시(마감일 없음)·이미 마감된 글에는 버튼을 두지 않는다
  // 인자 순서: deadlineEnd(신청마감일, 마감일문구). 뒤집으면 "2026-02-02 ~ 2026-12-11" 의 첫 날짜가
  // 마감일로 잡혀 기간 시작일이 저장된다 (2026-12-04 라이브 확인).
  const calEnd = dl.days !== null && !dl.closed ? deadlineEnd(post.신청마감일, post.마감일) : null;
  const postUrl = `${SITE_URL}/post/${encodeURIComponent(post.슬러그)}`;
  const deadline = dday ? `${dl.text} · ${dl.dday}` : dl.text;
  // 본문 속 맨글자 주소(gwwell.kr/…, 네이버 단축 주소)는 눌리게
  // 본문 중간의 '정부 사이트 원문 보기'(.source-link)는 여기서 걷어 낸다 — 글 끝 신청 안내로 모은다(2026-12-13)
  const rawBody = post.가공본문 && post.본문_HTML ? splitRefinedHtml(post.본문_HTML, !!post.문의) : null;
  const partA = rawBody ? stripSourceLinks(rawBody[0]) : { html: "", links: [] as SourceLink[] };
  const partB = rawBody ? stripSourceLinks(rawBody[1]) : { html: "", links: [] as SourceLink[] };
  const bodyA = rawBody ? linkifyHtml(partA.html) : "";
  const bodyB = rawBody ? linkifyHtml(partB.html) : "";
  // 원문 주소(공식URL)가 비어 있는 글에서만 쓴다 — 보통은 글 끝 CTA·신뢰 박스의 공고 원문 링크가 그 역할을 한다
  const bodySourceLink = [...partA.links, ...partB.links][0] ?? null;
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
  // 상단 광고(post-top)를 둘 만큼 이 글에 우리가 쓴 내용이 있는지 — 원문 그대로뿐인 글에는 두지 않는다(lib/ad-policy)
  const topAd = canShowPostTopAd(!!(post.가공본문 && post.본문_HTML), !!post.해설);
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
    reviewTotal > 0 && { id: "community", label: "회원 후기" },
    g?.reviews?.length && { id: "reviews", label: "신청 후기" },
  ].filter(Boolean) as { id: string; label: string }[];

  const facts: { label: string; value?: string; node?: React.ReactNode; strong?: boolean }[] = [
    // 2차 가공 본문에는 '이만큼 받아요' 섹션이 같은 내용을 담고 있어 카드로 한 번 더 보여주지 않는다
    !post.가공본문 && post.지원금액 && { label: "지원 내용", value: plainText(post.지원금액), strong: true },
    { label: "신청 기간", value: dl.text }, // D-day 는 바로 위 배지에 있다
    region && { label: "지역", value: region },
    // 문의처가 부서 이름까지 담고 있으면 담당 칸은 같은 말의 반복이다
    post.담당 && !post.문의 && { label: "담당", value: post.담당 },
    // 문의처가 여러 지점이면 한 곳만 보이고 나머지는 접힌다 (ContactLines)
    post.문의 && { label: "문의", node: <ContactLines raw={post.문의} /> },
  ].filter(Boolean) as { label: string; value?: string; node?: React.ReactNode; strong?: boolean }[];

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(post, source)) }} />
      <FloatingNav />
      <div className="max-w-5xl mx-auto px-4 py-8">
        <BackButton />

        {/* 경로 */}
        <div className="mt-3">
          <Breadcrumbs label="현재 위치" separator="›" variant="supporting">
          <BreadcrumbItem href="/">홈</BreadcrumbItem>
          {post.카테고리 && (
            <>
<BreadcrumbItem href={catPage ? `/category/${catPage.slug}` : `/?cat=${encodeURIComponent(post.카테고리)}&all=1`}>{categoryLabel(post.카테고리)} 지원사업</BreadcrumbItem>
            </>
          )}
        </Breadcrumbs>
        </div>

        <div className="flex flex-col lg:flex-row gap-6 mt-4">
          {/* ── 본문 ── */}
          <article className="flex-1 min-w-0 space-y-4">
            {/* 마감 정리가 내린 글(소프트 딜리트) — 목록·검색에서는 빠졌고 주소로만 들어온 사람에게 이유와 대안을 준다 */}
            {post.마감 && (
              <Banner
                status="warning"
                title="마감된 지원사업입니다"
                description={
                  <>
                    <span className="block">
                      신청 기간이 끝나 목록과 검색에서 내려갔어요. 내용은 참고용으로 남겨 두었으니,
                      지금 신청할 수 있는 비슷한 지원은 아래 ‘이런 지원사업도 있어요’에서 확인해 보세요.
                    </span>
                    {deadline && <span className="mt-1.5 block">신청 기간: {deadline}</span>}
                  </>
                }
              />
            )}
            {/* 마감 안내 바로 밑 — 지금 신청할 수 있는 비슷한 지원 3건 (상세 하단과 같은 점수식) */}
            {post.마감 && (
              <ExpiredNearby
                slug={post.슬러그}
                category={post.카테고리}
                region={post.시도}
                district={post.시군구}
                title={post.제목}
              />
            )}
            <header id="post-header"><Card elevation="low" padding={6}>
              <div className="flex flex-wrap items-center gap-2 mb-3">
                {yearCheck && <Badge variant="warning" label={yearCheck.label} />}
                {dday && (
                  <Badge variant={!dl.closed && dl.days !== null && dl.days <= 7 ? "error" : "neutral"} label={dday} />
                )}
                {post.카테고리 && (
                  <Badge label={categoryLabel(post.카테고리)} style={{ backgroundColor: `${color}15`, color, border: `1px solid ${color}30` }} />
                )}
                {/* 회원 후기가 쌓였으면 제목 바로 위에서 보여 준다 — 눌러서 아래 후기 칸으로 내려간다 */}
                {reviewTotal > 0 && (
                  <a href="#community" className="hover:brightness-95" aria-label={`회원 후기·꿀팁 ${reviewTotal}건 — 후기 칸으로 이동`}>
                    <Badge variant="info" label={`회원 후기 ${reviewTotal}`} />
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
              <Heading level={1}>
                {post.제목}
              </Heading>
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
                      {f.node ?? <span className="line-clamp-3">{f.value}</span>}
                    </dd>
                  </div>
                ))}
              </dl>

              {yearCheck && (
                <p className="mt-3 text-xs leading-relaxed text-[var(--text-subtle)]">{yearCheck.reason}</p>
              )}

              {(post.출처 || post.확인일) && (
                <p className="mt-4 text-xs text-[var(--text-subtle)]">
                  {post.출처 && <>출처: {post.출처}</>}
                  {post.출처 && post.확인일 && " · "}
                  {post.확인일 && <>정보 확인일: {post.확인일.slice(0, 10)}</>}
                </p>
              )}

              {/* 원문·신청으로 가는 외부 버튼은 제목 카드에서 걷었다(2026-12-08).
                  예전에는 첫 화면 카드 안에 '신청 페이지로 가기 / 공고 원문 보기'가 있어서
                  대상·금액·신청 방법을 읽기 전에 정부 사이트로 빠져나갔다.
                  밖으로 나가는 버튼은 본문 끝 '신청 안내' 카드(id="apply-cta") 한 곳에만 둔다.
                  첫 화면에는 아래 '신청 방법 보기 ↓'로 본문 안에서 이동하는 길만 남긴다. */}

              {/* 공유 + 휴대폰 신청·찜 (넓은 화면은 오른쪽 카드가 맡는다) */}
              <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <ShareButtons title={post.제목} text={post.요약 ? plainText(post.요약) : undefined} url={postUrl} slug={post.슬러그} />
                  {/* 넓은 화면은 오른쪽 신청 기간 카드가 같은 버튼을 갖고 있다 — 여기서는 휴대폰만 */}
                  <div className="lg:hidden">
                    <AddToCalendar
                      title={post.제목}
                      end={calEnd}
                      url={postUrl}
                      summary={post.요약 ? plainText(post.요약) : undefined}
                      agency={post.출처}
                    />
                  </div>
                </div>
                {(primaryHref || post.id) && (
                  <div className="flex items-center gap-2 lg:hidden">
                    {post.id && <BookmarkButton programId={post.id} name={post.제목} size="sm" />}
                    {primaryHref && (
                      <Button label="신청 방법 보기 ↓" href={applyAnchor} />
                    )}
                  </div>
                )}
              </div>
            </Card></header>

            {post.해설?.quick && <GuideQuick quick={post.해설.quick} color={color} />}

            {/* 바로가기 — 휴대폰에서 9,000px 넘는 글이라 후기·FAQ 까지 한 번에 내려갈 길을 준다 */}
            {toc.length >= 3 && (
              <nav aria-label="이 글에서 바로가기" className="flex flex-wrap gap-2">
                {toc.map((t) => (
                  <Button key={t.id} href={`#${t.id}`} label={t.label} size="lg" />
                ))}
              </nav>
            )}

            {/* 휴대폰: 용어 풀이(접힘)와 후기 미리보기를 글 위쪽에 — 넓은 화면은 오른쪽 카드 아래에 있다 */}
            <div className="space-y-3 lg:hidden">
              <GlossaryBox terms={terms} variant="fold" />
              {post.해설?.reviews && <ReviewTeaser reviews={post.해설.reviews} />}
            </div>

            {/* 상단 광고 — '한눈에 보기'·바로가기를 읽은 지점. 휴대폰은 왼쪽 레일이 없어 첫 스크롤에서 보이는
                광고가 여기뿐이다(2026-12-17). 제목 카드 안이 아니라 그 아래라 첫 화면은 콘텐츠로 시작하고,
                휴대폰의 ‘신청 방법 보기 ↓’·공유 버튼과도 떨어져 있다. 2차 가공 본문도 해설도 없는
                원문 그대로의 글에는 두지 않는다 — 그런 화면에서 글보다 광고가 먼저 보이면 도어웨이로 읽힌다. */}
            {topAd && <AdGate surface="in-article" slot="post-top" className="ad-banner-wrap" />}

            {/* 본문 중간 광고(post-mid)는 본문의 '신청은 이렇게 해요'를 읽은 뒤에 둔다 — 예전에는 자격·금액(이런 분이/이만큼)을
                읽기 전에 떠서, 지원 내용을 확인하러 온 사람이 광고를 먼저 만났다(2026-12-04 이동). */}
            {!post.가공본문 && !post.요약 && (
              <Banner
                status="info"
                title="정부 원문 그대로 보여 드려요"
                description="쉬운 말 정리와 해설은 준비 중이에요. 공고 원문은 글 맨 끝 ‘신청 안내’에서 확인할 수 있어요."
              />
            )}

            {post.가공본문 && post.본문_HTML ? (
              <Card elevation="low" padding={0}><div className="prose prose-lg max-w-none p-6 sm:p-8 prose-h2:text-lg prose-h2:mt-8 prose-h2:mb-3 first:prose-h2:mt-0">
                <div dangerouslySetInnerHTML={{ __html: bodyA }} />
                {bodyB && <div dangerouslySetInnerHTML={{ __html: bodyB }} />}
                {/* 본문 광고 1개 — 자격·금액과 '신청은 이렇게'를 다 읽은 본문 끝 (2026-12-04 이동) */}
                <div className="not-prose -mx-6 sm:-mx-8">
                  <AdGate surface="in-article" slot="post-mid" className="ad-banner-wrap" />
                </div>
              </div></Card>
            ) : post.본문_HTML ? (
              <>
                <Card elevation="low" padding={0}>
                  <div className="prose prose-lg max-w-none p-6" dangerouslySetInnerHTML={{ __html: legacyHtml ?? "" }} />
                </Card>
                <AdGate surface="in-article" slot="post-mid" className="ad-banner-wrap" />
              </>
            ) : (
              <Card elevation="low" padding={6}><div className="space-y-5">
                {post.지원대상 && (
                  <section>
                    <Heading level={2} className="mb-3">
                      <span className="mr-2 w-0.5 h-4 rounded-full inline-block align-middle" style={{ backgroundColor: color }} />
                      이런 분이 받을 수 있어요
                    </Heading>
                    <Card variant="muted" padding={4}>
                      <div className="text-sm text-[var(--text-muted)] leading-relaxed whitespace-pre-line">{post.지원대상}</div>
                    </Card>
                  </section>
                )}

                {post.신청방법 && (
                  <section>
                    <Heading level={2} className="mb-3">
                      <span className="mr-2 w-0.5 h-4 rounded-full inline-block align-middle" style={{ backgroundColor: color }} />
                      신청은 이렇게 해요
                    </Heading>
                    <div className="space-y-2">
                      {post.신청방법.split(/\n|(?=\d+\.)/).filter((s) => s.trim()).map((step, i) => (
                        <Card key={i} variant="muted" padding={3}><div className="flex items-start gap-3">
                          <span
                            className="flex-shrink-0 w-5 h-5 rounded-full text-white text-xs font-bold flex items-center justify-center mt-0.5"
                            style={{ backgroundColor: color }}
                          >
                            {i + 1}
                          </span>
                          <p className="text-sm text-[var(--text-muted)] leading-relaxed [&_a]:underline [&_a]:underline-offset-2" dangerouslySetInnerHTML={{ __html: linkifyHtml(plainText(step.replace(/^\d+\.\s*/, "").trim())) }} />
                        </div></Card>
                      ))}
                    </div>
                  </section>
                )}

                <AdGate surface="in-article" slot="post-mid" className="ad-banner-wrap" />
              </div></Card>
            )}

            {/* 휴대폰: 신청 방법('신청은 이렇게 해요')을 읽은 바로 그 자리 — 넓은 화면은 오른쪽 카드에 있다.
                본문이 세 갈래(가공본문+원문 / 원문만 / 폴백)로 갈려도 어느 쪽이든 본문 끝 = 신청 방법 끝이다 */}
            {post.해설 && (
              <div className="lg:hidden">
                <RelatedForms
                  forms={post.해설.forms ?? []}
                  slug={post.슬러그}
                  variant="inline"
                  hasDocs={detail.docs.length > 0 || (post.해설.documents?.length ?? 0) > 0}
                />
              </div>
            )}

            <MedianIncomeBox percents={medianPercents} color={color} texts={[post.지원대상, post.요약]} />

            {/* 해설(guide)이 아직 없는 글 — 서류·함정·기준 변경은 원문에서 뽑은 값만으로도 보여 준다 */}
            {!post.해설 && (detail.pitfalls.length > 0 || detail.docs.length > 0 || detail.yearChanges.length > 0) && (
              <div className="space-y-4">
                <PitfallsBlock pitfalls={detail.pitfalls} source={detail.pitfallsSource} color={color} />
                <YearChangesBlock changes={detail.yearChanges} color={color} />
                {detail.docs.length > 0 && <DocChecklist docs={detail.docs} slug={post.슬러그} />}
                {detail.docs.length > 0 && (
                  <RelatedForms forms={[]} slug={post.슬러그} variant="inline" hasDocs />
                )}
              </div>
            )}

            {post.해설 && (
              <ProgramGuideSections guide={post.해설} color={color} name={post.제목} detail={detail} slug={post.슬러그} />
            )}

            {/* 세 번째 광고 — 해설(FAQ)을 다 읽은 자리. 예전에는 글 맨 끝(휴대폰에서 82% 지점)이라 거의 보이지 않았고,
                두 번째 광고와 4,900px 떨어져 있었다. 개수는 그대로 3개, 신청 버튼과는 떨어져 있다 */}
            <AdGate surface="in-article" slot="post-bottom" className="ad-banner-wrap" />

            {/* 회원이 직접 남긴 후기·꿀팁 & 건의 — 공식 정보·해설을 읽은 자리에서 이어진다.
                누구나 전문을 읽는다(2026-11-30). 쓰기만 로그인 회원. */}
            {post.id && (
              <CommunityProgramReviews
                programId={post.id}
                programName={post.제목}
                // 바로 아래에 웹 후기가 실리면 빈 상태가 "후기가 없다"로 읽히지 않게 건수를 넘긴다 (2026-12-11)
                webReviewCount={post.해설?.reviews ? recentReviews(post.해설.reviews).length : 0}
              />
            )}

            {/* 경험 정보 — 공식 사실·해설 바로 아래에 따로. '놓치기 쉬운 점'·FAQ 를 읽은 흐름에서 이어진다.
                후기 카드 전체가 그 후기의 게시판 글로 가는 링크다(webReviewHrefs) */}
            {post.해설?.reviews && <ProgramReviews reviews={post.해설.reviews} name={post.제목} hrefs={webReviewHrefs} />}

            <DetailChanges
              slug={post.슬러그}
              category={post.카테고리}
              region={post.시도}
              district={post.시군구}
              programId={post.id}
              title={post.제목}
            />

            {/* 신청 전에 같이 보면 좋아요 — 공식 신청 링크보다 먼저.
                외부로 나가기 전에 계산기·상황 가이드·내 조건(/me)을 거치게 한다. 이 자리에는 광고를 두지 않는다(버튼 인접 금지). */}
            <section><Card elevation="low" padding={6}>
              <Heading level={2}>신청 전에 같이 보면 좋아요</Heading>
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
                  <Button key={t.href} href={t.href} label={`${t.label} →`} size="lg" />
                ))}
                {catPage && (
                  <Button href={`/category/${catPage.slug}`} label={`${catPage.label} 지원 전체 보기 →`} size="lg" />
                )}
              </div>
            </Card></section>

            {/* 같은 지역·같은 분야 카드 — 브라우저가 /api/post/related 로 받아 그린다 (DetailRelated.tsx).
                서버 HTML 에서 빼서 ISR 재생성 CPU 를 낮췄다. 검색에 실리는 본문이 아니라 탐색용 목록이다. */}
            <DetailPrograms
              slug={post.슬러그}
              category={post.카테고리}
              region={post.시도}
              district={post.시군구}
              regionLabel={region}
              regionHref={regionHref}
              categoryHref={catPage ? `/category/${catPage.slug}` : post.카테고리 ? `/?cat=${encodeURIComponent(post.카테고리)}&all=1` : null}
              categoryLabel={post.카테고리 ? categoryLabel(post.카테고리) : undefined}
              programId={post.id}
              title={post.제목}
              target={post.지원대상}
              color={color}
            />

            {/* 같은 분야 다른 지원사업 — 서버 HTML 의 **제목 링크 줄**(DetailSimilarLinks.tsx).
                위 DetailPrograms 카드와 달리 JS 없이도 크롤러가 상세 → 상세로 이어진다 (2026-12-12). */}
            <DetailSimilarLinks
              items={similarLinks}
              categoryLabel={post.카테고리 ? categoryLabel(post.카테고리) : "같은"}
            />

            {/* 분야가 다른 사이트와 이어지는 자리 — 주거는 공공임대모아, 창업은 비즈모아 */}
            {(post.카테고리 === "주거" || post.카테고리 === "창업") && (
              <MoaCrossLink kind={post.카테고리 === "주거" ? "housing" : "startup"} />
            )}

            {/* 같은 제도를 지역별로 비교하는 허브 — 사망위로금·장학금·출산축하금 글에만 붙는다 (제목으로 판정) */}
            <CompareHubLink title={post.제목} color={color} />

            {/* 하단 배너 — '신청 전에 같이 보면 좋아요'·‘다른 지원사업’을 지나 신뢰 박스 앞.
                휴대폰에서 글 맨 끝(45% 지점 이후)이 통째로 광고 없이 비어 있던 자리를 채운다(2026-12-17).
                외부로 나가는 신청 버튼(apply-cta)·알림 신청과는 한 칸씩 떨어져 있고, 글 맨 끝 구석도 아니다. */}
            <AdGate surface="in-article" slot="footer-banner" className="ad-banner-wrap" />

            {/* 신뢰 박스 — 출처·확인일·민간 서비스 고지·오류 신고. 본문을 다 읽은 자리에 고정 (2026-12-04) */}
            <TrustBox
              source={post.출처}
              agency={post.담당}
              contact={post.문의 ? <ContactLines raw={post.문의} /> : undefined}
              checkedAt={post.확인일}
              officialUrl={post.공식URL}
            />

            <AlertCta topic={catPage ? catPage.label : "비슷한"} />

            {/* 원문 주소가 DB에 없어 아래 카드·신뢰 박스가 링크를 못 만드는 글 — 본문에서 걷어 낸 원문 링크를
                글 맨 끝에서 한 번 보여 준다(2026-12-13). 보통은 카드의 '공고 원문 보기'가 그 역할을 한다. */}
            {bodySourceLink && !post.공식URL && (
              <p className="text-center text-[13px] text-[var(--text-subtle)]">
                <a href={bodySourceLink.href} target="_blank" rel="noopener noreferrer" className="py-3 underline underline-offset-2 hover:text-[var(--text)]">
                  {bodySourceLink.text || "정부 사이트 원문 보기"} ↗
                </a>
              </p>
            )}

            {/* 원문·신청 — 글의 맨 끝. 대상·금액·신청 방법·해설·체크리스트·계산기·비슷한 지원·신뢰 박스를
                다 본 뒤에 나가는 자리다(2026-12-08). 첫 화면 카드에 있던 같은 버튼은 여기로 모았다.
                링크는 없애지 않는다 — 실제 신청은 공고 원문·신청 페이지에서 하기 때문이다. */}
            {primaryHref && (
              <Card id="apply-cta" elevation="low" padding={6} className="text-center" style={{ borderTop: `3px solid ${color}` }}>
                <p className="text-sm text-[var(--text-muted)] mb-3">{cta.lead}</p>
                {dday && <p className={`text-xs font-bold mb-3 ${dl.closed ? "text-stone-500" : "text-[var(--danger)]"}`}>{dl.text} · {dl.dday}</p>}
                <TrackedLink event="official_click" params={{ slug: post.슬러그, place: "body" }}
                  href={primaryHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  button="primary"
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
              </Card>
            )}
            {/* 휴대폰 하단 고정 신청 바는 2026-11-30에 걷었다 — 화면 아래를 계속 덮고 있어
                본문보다 외부 이동을 재촉하는 것처럼 보였다는 지적. 신청·원문 링크는 본문의
                '신청 방법' 버튼과 아랫칸 카드에 그대로 있다. */}
          </article>

          {/* ── 오른쪽: 마감·찜 요약 카드 (광고 없음, 외부 링크 없음) ── */}
          <aside className="lg:w-64 space-y-4 sidebar-sticky self-start hidden lg:block max-h-[calc(100vh-92px)] overflow-y-auto">
            <Card elevation="low" padding={5} style={{ borderTop: `3px solid ${color}` }}>
              <p className="text-xs text-[var(--text-subtle)] mb-1">신청 기간</p>
              <p className={`text-sm font-semibold mb-4 ${dday ? (dl.closed ? "text-stone-500" : "text-[var(--danger)]") : "text-[var(--accent-dark)]"}`}>
                {deadline}
              </p>
              {post.id && <BookmarkButton programId={post.id} name={post.제목} size="lg" />}
              <div className="mt-2">
                <AddToCalendar
                  title={post.제목}
                  end={calEnd}
                  url={postUrl}
                  summary={post.요약 ? plainText(post.요약) : undefined}
                  agency={post.출처}
                  block
                />
              </div>
              {primaryHref && (
                <Button label="신청 방법 보기 ↓" variant="ghost" width="100%" href={applyAnchor} />
              )}
            </Card>
            {/* 서식·공고문 — 신청 기간 카드에 이어 두고, 후기 미리보기·어려운 말 풀이 위에 (휴대폰은 본문 흐름) */}
            {post.해설 && (
              <RelatedForms
                forms={post.해설.forms ?? []}
                slug={post.슬러그}
                variant="side"
                hasDocs={detail.docs.length > 0 || (post.해설.documents?.length ?? 0) > 0}
              />
            )}
            {/* 글을 읽는 동안 옆에서 같이 보이게 — 스크롤해도 따라온다 */}
            {post.해설?.reviews && <ReviewTeaser reviews={post.해설.reviews} />}
            <GlossaryBox terms={terms} variant="side" />
          </aside>
        </div>
      </div>
    </div>
  );
}
