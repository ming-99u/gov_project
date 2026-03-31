import { Metadata } from "next";
import { notFound } from "next/navigation";
import AdSlot from "@/components/AdSlot";
import BackButton from "@/components/BackButton";
import { fetchAirtable, escapeAirtableString } from "@/lib/airtable";
import { CATEGORY_COLORS } from "@/lib/constants";

export const revalidate = 3600;

/** 긁어온 본문HTML에서 실제 내용(div.content)만 추출 후 정리 */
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

interface PostData {
  제목: string;
  슬러그: string;
  카테고리: string;
  지원금액?: string;
  지원대상?: string;
  신청방법?: string;
  마감일?: string;
  공식URL?: string;
  메타설명?: string;
  본문_HTML?: string | null;
  발행일?: string;
  시도?: string;
  시군구?: string;
}

async function getPost(rawSlug: string): Promise<{ data: PostData; source: string } | null> {
  const slug = escapeAirtableString(decodeURIComponent(rawSlug));
  try {
    const postData = await fetchAirtable("블로그포스트", {
      filter: `{슬러그}='${slug}'`,
      pageSize: 1,
    });
    if (postData.records.length) {
      return { data: postData.records[0].fields as unknown as PostData, source: "post" };
    }
  } catch {
    // 폴백으로 계속 진행
  }

  try {
    const programData = await fetchAirtable("지원사업", {
      filter: `AND({슬러그}='${slug}',OR({발행상태}='published',{발행상태}='draft'))`,
      pageSize: 1,
    });
    if (!programData.records.length) return null;

    const f = programData.records[0].fields as Record<string, unknown>;
    return {
      data: {
        제목: f.사업명 as string,
        슬러그: f.슬러그 as string,
        카테고리: f.카테고리 as string,
        지원금액: f.지원금액 as string | undefined,
        지원대상: f.지원대상 as string | undefined,
        신청방법: f.신청방법 as string | undefined,
        마감일: f.마감일 as string | undefined,
        공식URL: f.공식URL as string | undefined,
        시도: f.시도 as string | undefined,
        시군구: f.시군구 as string | undefined,
        메타설명: `${f.지원대상} 대상 ${f.사업명} 지원사업 안내`,
        본문_HTML: f.본문HTML ? extractBodyContent(f.본문HTML as string) : null,
      },
      source: "program",
    };
  } catch (err) {
    console.error("[getPost] 지원사업 조회 실패:", err);
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Promise<Metadata> {
  const result = await getPost(params.slug);
  if (!result) return { title: "페이지를 찾을 수 없습니다" };
  const { data: post } = result;
  const siteUrl = process.env.NEXT_PUBLIC_URL || "https://bokji-alimi.com";
  const postUrl = `${siteUrl}/post/${params.slug}`;
  const ogImage = `${siteUrl}/og-image.png`;
  const description = post.메타설명 || post.제목;

  return {
    title: post.제목,
    description,
    alternates: {
      canonical: postUrl,
    },
    openGraph: {
      title: post.제목,
      description,
      type: "article",
      url: postUrl,
      siteName: "복지알리미",
      locale: "ko_KR",
      images: [{ url: ogImage, width: 1200, height: 630, alt: post.제목 }],
      ...(post.발행일 && { publishedTime: post.발행일 }),
    },
    twitter: {
      card: "summary_large_image",
      title: post.제목,
      description,
      images: [ogImage],
    },
  };
}

export default async function PostPage({ params }: { params: { slug: string } }) {
  const result = await getPost(params.slug);
  if (!result) notFound();

  const { data: post, source } = result;
  const color = CATEGORY_COLORS[post.카테고리] || "#64748b";
  const hasBlogContent = !!post.본문_HTML;

  return (
    <div className="min-h-screen bg-[#FAF8F5]">
      <div className="max-w-5xl mx-auto px-4 py-8">
        <BackButton />

        <div className="flex flex-col lg:flex-row gap-6 mt-4">
          {/* ── 본문 영역 ── */}
          <article className="flex-1 min-w-0 space-y-4">
            <AdSlot slot="post-top" />

            {hasBlogContent ? (
              <div
                className="prose prose-lg max-w-none rounded-2xl p-6 bg-white border border-[#F0EBE3] shadow-sm"
                dangerouslySetInnerHTML={{ __html: post.본문_HTML! }}
              />
            ) : (
              <div className="bg-white rounded-2xl overflow-hidden border border-[#F0EBE3] shadow-sm">
                {/* 히어로 */}
                <div
                  className="p-8 relative overflow-hidden"
                  style={{ background: `linear-gradient(135deg, ${color}12, ${color}06)` }}
                >
                  <div className="absolute inset-0 opacity-5"
                    style={{ background: `radial-gradient(circle at 80% 50%, ${color}, transparent 60%)` }} />
                  <span
                    className="text-xs font-semibold px-2.5 py-1 rounded-full relative inline-block mb-3"
                    style={{ backgroundColor: `${color}15`, color, border: `1px solid ${color}30` }}
                  >
                    {post.카테고리}
                  </span>
                  <h1 className="text-2xl font-bold mb-4 leading-snug text-stone-900 relative">
                    {post.제목}
                  </h1>
                  {post.지원금액 && (
                    <div className="inline-block px-4 py-2 rounded-xl relative bg-white border border-[#F0EBE3] shadow-sm">
                      <p className="text-xs text-stone-400">지원금액</p>
                      <p className="font-bold text-lg" style={{ color }}>{post.지원금액}</p>
                    </div>
                  )}
                </div>

                <div className="p-6 space-y-5">
                  {post.지원대상 && (
                    <section>
                      <h2 className="flex items-center gap-2 font-semibold text-stone-800 text-base mb-3">
                        <span className="w-0.5 h-4 rounded-full inline-block" style={{ backgroundColor: color }} />
                        지원 대상
                      </h2>
                      <div className="rounded-xl p-4 text-sm text-stone-600 leading-relaxed whitespace-pre-line bg-[#FAF8F5] border border-[#F0EBE3]">
                        {post.지원대상}
                      </div>
                    </section>
                  )}

                  {post.신청방법 && (
                    <section>
                      <h2 className="flex items-center gap-2 font-semibold text-stone-800 text-base mb-3">
                        <span className="w-0.5 h-4 rounded-full inline-block" style={{ backgroundColor: color }} />
                        신청 방법
                      </h2>
                      <div className="space-y-2">
                        {post.신청방법.split(/\n|(?=\d+\.)/).filter(Boolean).map((step, i) => (
                          <div key={i} className="flex items-start gap-3 rounded-xl p-3 bg-[#FAF8F5] border border-[#F0EBE3]">
                            <span
                              className="flex-shrink-0 w-5 h-5 rounded-full text-white text-xs font-bold flex items-center justify-center mt-0.5"
                              style={{ backgroundColor: color }}
                            >
                              {i + 1}
                            </span>
                            <p className="text-sm text-stone-600 leading-relaxed">
                              {step.replace(/^\d+\.\s*/, "").trim()}
                            </p>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {post.마감일 && post.마감일 !== "상시" ? (
                    <div className="flex items-center gap-3 p-4 rounded-xl bg-amber-50 border border-amber-100">
                      <span className="text-xl">📅</span>
                      <div>
                        <p className="text-xs text-amber-600 font-medium">신청 마감일</p>
                        <p className="font-semibold text-amber-700">{post.마감일}</p>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3 p-4 rounded-xl bg-emerald-50 border border-emerald-100">
                      <span className="text-xl">✅</span>
                      <div>
                        <p className="text-xs text-emerald-600 font-medium">신청 기간</p>
                        <p className="font-semibold text-emerald-700">상시 신청 가능</p>
                      </div>
                    </div>
                  )}

                  <AdSlot slot="post-mid" />

                  {post.공식URL && (
                    <a
                      href={post.공식URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block w-full text-center py-4 rounded-2xl text-white font-semibold text-sm hover:opacity-90 transition-opacity shadow-sm"
                      style={{ backgroundColor: color }}
                    >
                      공식 사이트에서 신청하기 →
                    </a>
                  )}
                </div>
              </div>
            )}

            {hasBlogContent && post.공식URL && (
              <div className="rounded-2xl p-6 text-center bg-white border border-[#F0EBE3] shadow-sm"
                style={{ borderTop: `3px solid ${color}` }}>
                <p className="text-sm text-slate-500 mb-3">지금 바로 신청하세요!</p>
                <a
                  href={post.공식URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block px-8 py-3 rounded-xl text-white font-semibold hover:opacity-90 transition-opacity shadow-sm"
                  style={{ backgroundColor: color }}
                >
                  공식 사이트 바로가기 →
                </a>
              </div>
            )}

            <script
              type="application/ld+json"
              dangerouslySetInnerHTML={{
                __html: JSON.stringify(
                  source === "post"
                    ? {
                        "@context": "https://schema.org",
                        "@type": "Article",
                        headline: post.제목,
                        description: post.메타설명 || post.제목,
                        url: `${process.env.NEXT_PUBLIC_URL || "https://bokji-alimi.com"}/post/${post.슬러그}`,
                        inLanguage: "ko-KR",
                        image: {
                          "@type": "ImageObject",
                          url: `${process.env.NEXT_PUBLIC_URL || "https://bokji-alimi.com"}/og-image.png`,
                          width: 1200,
                          height: 630,
                        },
                        author: {
                          "@type": "Organization",
                          name: "복지알리미",
                          url: process.env.NEXT_PUBLIC_URL || "https://bokji-alimi.com",
                        },
                        publisher: {
                          "@type": "Organization",
                          name: "복지알리미",
                          logo: {
                            "@type": "ImageObject",
                            url: `${process.env.NEXT_PUBLIC_URL || "https://bokji-alimi.com"}/og-image.png`,
                          },
                        },
                        ...(post.발행일 && { datePublished: post.발행일 }),
                        ...(post.발행일 && { dateModified: post.발행일 }),
                      }
                    : {
                        "@context": "https://schema.org",
                        "@type": "GovernmentService",
                        name: post.제목,
                        description: post.메타설명 || post.제목,
                        url: `${process.env.NEXT_PUBLIC_URL || "https://bokji-alimi.com"}/post/${post.슬러그}`,
                        inLanguage: "ko-KR",
                        provider: {
                          "@type": "GovernmentOrganization",
                          name: "대한민국 정부",
                        },
                        ...(post.시도 && {
                          areaServed: {
                            "@type": "AdministrativeArea",
                            name: [post.시도, post.시군구].filter(Boolean).join(" "),
                          },
                        }),
                        ...(post.지원대상 && {
                          audience: { "@type": "Audience", audienceType: post.지원대상 },
                        }),
                        ...(post.발행일 && { datePublished: post.발행일 }),
                      }
                ),
              }}
            />
          </article>

          {/* ── 사이드바 ── */}
          <aside className="lg:w-64 space-y-4 sidebar-sticky">
            <div
              className="bg-white rounded-2xl p-5 border border-[#F0EBE3] shadow-sm"
              style={{ borderTop: `3px solid ${color}` }}
            >
              <span
                className="text-xs font-semibold px-2.5 py-1 rounded-full mb-3 inline-block"
                style={{ backgroundColor: `${color}15`, color, border: `1px solid ${color}25` }}
              >
                {post.카테고리}
              </span>
              <h2 className="font-semibold text-stone-800 text-sm mb-4 leading-snug">{post.제목}</h2>

              {post.지원금액 && (
                <div className="mb-3 pb-3 border-b border-[#F0EBE3]">
                  <p className="text-xs text-stone-400 mb-1">지원금액</p>
                  <p className="font-semibold text-sm" style={{ color }}>{post.지원금액}</p>
                </div>
              )}

              {post.지원대상 && (
                <div className="mb-4">
                  <p className="text-xs text-stone-400 mb-1">지원대상</p>
                  <p className="text-xs text-stone-500 line-clamp-3 leading-relaxed">{post.지원대상}</p>
                </div>
              )}

              {(post.시도 || post.시군구) && (
                <div className="mb-3 pb-3 border-b border-[#F0EBE3]">
                  <p className="text-xs text-stone-400 mb-1">지역</p>
                  <p className="text-xs text-stone-500">
                    📍 {[post.시도, post.시군구].filter(Boolean).join(" ")}
                  </p>
                </div>
              )}

              {post.마감일 && post.마감일 !== "상시" ? (
                <div className="mb-4">
                  <p className="text-xs text-stone-400 mb-1">마감일</p>
                  <p className="text-xs font-medium text-rose-500">{post.마감일}</p>
                </div>
              ) : (
                <div className="mb-4">
                  <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-100">
                    상시 신청
                  </span>
                </div>
              )}

              {post.공식URL && (
                <a
                  href={post.공식URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block w-full text-center py-2.5 rounded-xl text-white font-semibold text-sm hover:opacity-90 transition-opacity shadow-sm"
                  style={{ backgroundColor: color }}
                >
                  신청하기 →
                </a>
              )}
            </div>

            <AdSlot slot="sidebar-sticky" />
          </aside>
        </div>
      </div>
    </div>
  );
}
