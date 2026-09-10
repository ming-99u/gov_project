import { Fragment } from "react";
import { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import AdGate from "@/components/AdGate";
import BackButton from "@/components/BackButton";
import ProgramCard from "@/components/ProgramCard";
import { findPostBySlug, findProgramBySlug, listRelatedPrograms } from "@/lib/db";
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
          메타설명: post.meta_description ?? undefined,
          본문_HTML: post.content_html ?? null,
          발행일: post.published_at ?? undefined,
        },
        source: "post",
      };
    }
  } catch (err) {
    console.error("[getPost] blog_posts 조회 실패:", err);
    // 폴백으로 계속 진행
  }

  // 2순위(폴백): programs 원본
  try {
    const program = await findProgramBySlug(slug);
    if (!program) return null;

    return {
      data: {
        제목: program.name ?? "",
        슬러그: program.slug ?? slug,
        카테고리: program.category ?? "",
        지원금액: program.amount ?? undefined,
        지원대상: program.target ?? undefined,
        신청방법: program.apply_method ?? undefined,
        마감일: program.deadline ?? undefined,
        공식URL: program.url ?? undefined,
        시도: program.region ?? undefined,
        시군구: program.district ?? undefined,
        메타설명: `${program.target ?? ""} 대상 ${program.name} 지원사업 안내`,
        본문_HTML: program.content_html ? extractBodyContent(program.content_html) : null,
      },
      source: "program",
    };
  } catch (err) {
    console.error("[getPost] programs 조회 실패:", err);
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
  const { data } = result;
  const siteUrl = process.env.NEXT_PUBLIC_URL || "https://bokji-alimi.com";
  const description = data.지원금액
    ? `최대 ${data.지원금액} | ${data.메타설명 || data.지원대상 || ""}`
    : data.메타설명 || data.지원대상 || "";
  const pageUrl = `${siteUrl}/post/${data.슬러그}`;
  return {
    title: `${data.제목} | 복지알리미`,
    description,
    openGraph: {
      title: data.제목,
      description,
      type: "article",
      url: pageUrl,
      siteName: "복지알리미",
      images: [{ url: `${siteUrl}/og-default.png`, width: 1200, height: 630, alt: data.제목 }],
    },
    twitter: {
      card: "summary_large_image",
      title: data.제목,
      description,
    },
    alternates: { canonical: pageUrl },
  };
}

async function getRelatedPrograms(category: string, currentSlug: string) {
  return listRelatedPrograms(category, currentSlug, 4);
}

export default async function PostPage({ params }: { params: { slug: string } }) {
  const result = await getPost(params.slug);
  if (!result) notFound();

  const { data: post, source } = result;
  const color = CATEGORY_COLORS[post.카테고리] || "#64748b";
  const hasBlogContent = !!post.본문_HTML;
  const relatedPrograms = await getRelatedPrograms(post.카테고리, post.슬러그);

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="max-w-5xl mx-auto px-4 py-8">
        <BackButton />

        <div className="flex flex-col lg:flex-row gap-6 mt-4">
          {/* ── 본문 영역 ── */}
          <article className="flex-1 min-w-0 space-y-4">
            {/* 본문 진입 직전 — 첫 화면에서 가장 잘 보이는 자리 */}
            <AdGate surface="in-article" slot="post-top" className="ad-banner-wrap" />

            {hasBlogContent ? (
              <div
                className="prose prose-lg max-w-none rounded-2xl p-6 bg-white border border-[var(--border)] shadow-sm"
                dangerouslySetInnerHTML={{ __html: post.본문_HTML! }}
              />
            ) : (
              <div className="bg-white rounded-2xl overflow-hidden border border-[var(--border)] shadow-sm">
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
                  <h1 className="text-2xl font-bold mb-4 leading-snug text-[var(--text)] relative">
                    {post.제목}
                  </h1>
                  {post.지원금액 && (
                    <div className="inline-block px-4 py-2 rounded-xl relative bg-white border border-[var(--border)] shadow-sm">
                      <p className="text-xs text-[var(--text-subtle)]">지원금액</p>
                      <p className="font-bold text-lg" style={{ color }}>{post.지원금액}</p>
                    </div>
                  )}
                </div>

                <div className="p-6 space-y-5">
                  {post.지원대상 && (
                    <section>
                      <h2 className="flex items-center gap-2 font-semibold text-[var(--text)] text-base mb-3">
                        <span className="w-0.5 h-4 rounded-full inline-block" style={{ backgroundColor: color }} />
                        지원 대상
                      </h2>
                      <div className="rounded-xl p-4 text-sm text-[var(--text-muted)] leading-relaxed whitespace-pre-line bg-[var(--bg)] border border-[var(--border)]">
                        {post.지원대상}
                      </div>
                    </section>
                  )}

                  {post.신청방법 && (
                    <section>
                      <h2 className="flex items-center gap-2 font-semibold text-[var(--text)] text-base mb-3">
                        <span className="w-0.5 h-4 rounded-full inline-block" style={{ backgroundColor: color }} />
                        신청 방법
                      </h2>
                      <div className="space-y-2">
                        {post.신청방법.split(/\n|(?=\d+\.)/).filter(Boolean).map((step, i) => (
                          <div key={i} className="flex items-start gap-3 rounded-xl p-3 bg-[var(--bg)] border border-[var(--border)]">
                            <span
                              className="flex-shrink-0 w-5 h-5 rounded-full text-white text-xs font-bold flex items-center justify-center mt-0.5"
                              style={{ backgroundColor: color }}
                            >
                              {i + 1}
                            </span>
                            <p className="text-sm text-[var(--text-muted)] leading-relaxed">
                              {step.replace(/^\d+\.\s*/, "").trim()}
                            </p>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {post.마감일 && post.마감일 !== "상시" ? (
                    <div className="flex items-center gap-3 p-4 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)]">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--r-md)] bg-[var(--surface)] text-[var(--accent-dark)]"><svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M8 2v3M16 2v3M3.5 8.5h17M4 6h16a1 1 0 011 1v13a1 1 0 01-1 1H4a1 1 0 01-1-1V7a1 1 0 011-1z" /></svg></span>
                      <div>
                        <p className="text-xs text-[var(--accent)] font-medium">신청 마감일</p>
                        <p className="font-semibold text-[var(--accent-dark)]">{post.마감일}</p>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3 p-4 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)]">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--r-md)] bg-[var(--surface)] text-[var(--accent-dark)]"><svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.5l4.5 4.5 10.5-10.5" /></svg></span>
                      <div>
                        <p className="text-xs text-[var(--accent-dark)] font-medium">신청 기간</p>
                        <p className="font-semibold text-[var(--accent-dark)]">상시 신청 가능</p>
                      </div>
                    </div>
                  )}

                  <AdGate surface="in-article" slot="post-mid" />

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
              <div className="rounded-2xl p-6 text-center bg-white border border-[var(--border)] shadow-sm"
                style={{ borderTop: `3px solid ${color}` }}>
                <p className="text-sm text-[var(--text-muted)] mb-3">지금 바로 신청하세요!</p>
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
                __html: JSON.stringify({
                  "@context": "https://schema.org",
                  "@type": source === "post" ? "Article" : "GovernmentService",
                  name: post.제목,
                  description: post.메타설명,
                  ...(post.발행일 && { datePublished: post.발행일 }),
                }),
              }}
            />

            {relatedPrograms.length > 0 && (
              <section className="mt-8">
                <h2 className="text-base font-bold text-[var(--text)] mb-4 flex items-center gap-2">
                  <span
                    className="w-1 h-4 rounded-full inline-block"
                    style={{ backgroundColor: color }}
                  />
                  이런 지원사업도 있어요
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {relatedPrograms.map((rec, i) => (
                    <Fragment key={rec.id}>
                      <ProgramCard data={rec as Parameters<typeof ProgramCard>[0]["data"]} />
                      {/* 본문을 다 읽고 다음 걸 고르는 지점 */}
                      {i === 1 && relatedPrograms.length > 2 && (
                        <div className="sm:col-span-2">
                          <AdGate surface="in-article" slot="grid" className="ad-banner-wrap" />
                        </div>
                      )}
                    </Fragment>
                  ))}
                </div>
                <div className="mt-4 text-center">
                  <Link
                    href={`/?cat=${encodeURIComponent(post.카테고리)}`}
                    className="inline-flex items-center gap-1.5 text-sm font-medium px-4 py-2 rounded-xl border transition-colors"
                    style={{ color, borderColor: `${color}30`, backgroundColor: `${color}08` }}
                  >
                    {post.카테고리} 지원사업 전체 보기 →
                  </Link>
                </div>
              </section>
            )}
          </article>

          {/* ── 사이드바 ── */}
          <aside className="lg:w-64 space-y-4 sidebar-sticky">
            <div
              className="bg-white rounded-2xl p-5 border border-[var(--border)] shadow-sm"
              style={{ borderTop: `3px solid ${color}` }}
            >
              <span
                className="text-xs font-semibold px-2.5 py-1 rounded-full mb-3 inline-block"
                style={{ backgroundColor: `${color}15`, color, border: `1px solid ${color}25` }}
              >
                {post.카테고리}
              </span>
              <h2 className="font-semibold text-[var(--text)] text-sm mb-4 leading-snug">{post.제목}</h2>

              {post.지원금액 && (
                <div className="mb-3 pb-3 border-b border-[var(--border)]">
                  <p className="text-xs text-[var(--text-subtle)] mb-1">지원금액</p>
                  <p className="font-semibold text-sm" style={{ color }}>{post.지원금액}</p>
                </div>
              )}

              {post.지원대상 && (
                <div className="mb-4">
                  <p className="text-xs text-[var(--text-subtle)] mb-1">지원대상</p>
                  <p className="text-xs text-[var(--text-muted)] line-clamp-3 leading-relaxed">{post.지원대상}</p>
                </div>
              )}

              {(post.시도 || post.시군구) && (
                <div className="mb-3 pb-3 border-b border-[var(--border)]">
                  <p className="text-xs text-[var(--text-subtle)] mb-1">지역</p>
                  <p className="text-xs text-[var(--text-muted)]">
                    📍 {[post.시도, post.시군구].filter(Boolean).join(" ")}
                  </p>
                </div>
              )}

              {post.마감일 && post.마감일 !== "상시" ? (
                <div className="mb-4">
                  <p className="text-xs text-[var(--text-subtle)] mb-1">마감일</p>
                  <p className="text-xs font-medium text-[var(--danger)]">{post.마감일}</p>
                </div>
              ) : (
                <div className="mb-4">
                  <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent-dark)] border border-[var(--accent-border)]">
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

            <AdGate surface="side" slot="sidebar-sticky" />
          </aside>
        </div>
      </div>
    </div>
  );
}
