import { Metadata } from "next";
import { notFound } from "next/navigation";
import AdSlot from "@/components/AdSlot";
import BackButton from "@/components/BackButton";
import { fetchAirtable } from "@/lib/airtable";

export const revalidate = 3600;

/** 긁어온 본문HTML에서 실제 내용(div.content)만 추출 후 정리 */
function extractBodyContent(html: string): string {
  const match = html.match(/<div[^>]*class=["']content["'][^>]*>([\s\S]*?)<\/div>\s*(?:<!--|<input)/);
  const raw = match ? match[1].trim() : html;

  // <br> 사이 공백/개행 포함해서 2개 이상이면 단락 구분
  return raw
    .replace(/\t+/g, "")
    .replace(/(<br\s*\/?>[\s\n\r]*){2,}/gi, "</p><p>")
    .replace(/^/, "<p>")
    .replace(/$/, "</p>")
    .trim();
}

const CATEGORY_COLORS: Record<string, string> = {
  출산: "#e91e8c",
  육아: "#10b981",
  청년: "#3b82f6",
  주거: "#f59e0b",
  창업: "#7c3aed",
  기타복지: "#64748b",
};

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
  try {
    // 1순위: 블로그포스트 테이블에서 조회
    const postData = await fetchAirtable("블로그포스트", {
      filter: `{슬러그}='${slug}'`,
      pageSize: 1,
    });
    if (postData.records.length) {
      return { data: postData.records[0].fields as unknown as PostData, source: "post" };
    }
  } catch {
    // 블로그포스트 조회 실패 시 폴백으로 계속 진행
  }

  try {
    // 2순위 (폴백): 지원사업 테이블에서 직접 조회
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
  const { data } = result;
  return {
    title: data.제목,
    description: data.메타설명,
    openGraph: { title: data.제목, description: data.메타설명, type: "article" },
  };
}

export default async function PostPage({ params }: { params: { slug: string } }) {
  const result = await getPost(params.slug);
  if (!result) notFound();

  const { data: post, source } = result;
  const color = CATEGORY_COLORS[post.카테고리] || "#64748b";
  const hasBlogContent = !!post.본문_HTML;

  return (
    <div className="min-h-screen bg-[#09090b]">
      <div className="max-w-5xl mx-auto px-4 py-8">
        <BackButton />

        <div className="flex flex-col lg:flex-row gap-6 mt-4">
          {/* ── 본문 영역 ── */}
          <article className="flex-1 min-w-0 space-y-4">
            <AdSlot slot="post-top" />

            {hasBlogContent ? (
              <div
                className="prose prose-lg max-w-none rounded-2xl p-6"
                style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}
                dangerouslySetInnerHTML={{ __html: post.본문_HTML! }}
              />
            ) : (
              <div className="rounded-2xl overflow-hidden" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                {/* 히어로 */}
                <div
                  className="p-8 text-white relative overflow-hidden"
                  style={{ background: `linear-gradient(135deg, ${color}33, ${color}18)` }}
                >
                  <div className="absolute inset-0 opacity-10"
                    style={{ background: `radial-gradient(circle at 80% 50%, ${color}, transparent 60%)` }} />
                  <span
                    className="text-xs font-semibold px-2.5 py-1 rounded-full relative"
                    style={{ backgroundColor: `${color}30`, color, border: `1px solid ${color}40` }}
                  >
                    {post.카테고리}
                  </span>
                  <h1 className="text-2xl font-bold mt-3 mb-4 leading-snug text-zinc-100 relative">
                    {post.제목}
                  </h1>
                  {post.지원금액 && (
                    <div className="inline-block px-4 py-2 rounded-xl relative" style={{ background: "rgba(255,255,255,0.10)" }}>
                      <p className="text-xs text-white/60">지원금액</p>
                      <p className="font-bold text-lg text-white">{post.지원금액}</p>
                    </div>
                  )}
                </div>

                <div className="p-6 space-y-5">
                  {post.지원대상 && (
                    <section>
                      <h2 className="flex items-center gap-2 font-semibold text-zinc-200 text-base mb-3">
                        <span className="w-0.5 h-4 rounded-full inline-block" style={{ backgroundColor: color }} />
                        지원 대상
                      </h2>
                      <div className="rounded-xl p-4 text-sm text-zinc-400 leading-relaxed whitespace-pre-line"
                        style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                        {post.지원대상}
                      </div>
                    </section>
                  )}

                  {post.신청방법 && (
                    <section>
                      <h2 className="flex items-center gap-2 font-semibold text-zinc-200 text-base mb-3">
                        <span className="w-0.5 h-4 rounded-full inline-block" style={{ backgroundColor: color }} />
                        신청 방법
                      </h2>
                      <div className="space-y-2">
                        {post.신청방법.split(/\n|(?=\d+\.)/).filter(Boolean).map((step, i) => (
                          <div key={i} className="flex items-start gap-3 rounded-xl p-3"
                            style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                            <span
                              className="flex-shrink-0 w-5 h-5 rounded-full text-white text-xs font-bold flex items-center justify-center mt-0.5"
                              style={{ backgroundColor: `${color}40`, color }}
                            >
                              {i + 1}
                            </span>
                            <p className="text-sm text-zinc-400 leading-relaxed">
                              {step.replace(/^\d+\.\s*/, "").trim()}
                            </p>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {post.마감일 && post.마감일 !== "상시" ? (
                    <div className="flex items-center gap-3 p-4 rounded-xl"
                      style={{ background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.20)" }}>
                      <span className="text-xl">📅</span>
                      <div>
                        <p className="text-xs text-amber-500 font-medium">신청 마감일</p>
                        <p className="font-semibold text-amber-300">{post.마감일}</p>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3 p-4 rounded-xl"
                      style={{ background: "rgba(16,185,129,0.08)", border: "1px solid rgba(16,185,129,0.20)" }}>
                      <span className="text-xl">✅</span>
                      <div>
                        <p className="text-xs text-emerald-500 font-medium">신청 기간</p>
                        <p className="font-semibold text-emerald-300">상시 신청 가능</p>
                      </div>
                    </div>
                  )}

                  <AdSlot slot="post-mid" />

                  {post.공식URL && (
                    <a
                      href={post.공식URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block w-full text-center py-4 rounded-2xl text-white font-semibold text-sm hover:opacity-90 transition-opacity"
                      style={{ backgroundColor: color }}
                    >
                      공식 사이트에서 신청하기 →
                    </a>
                  )}
                </div>
              </div>
            )}

            {hasBlogContent && post.공식URL && (
              <div className="rounded-2xl p-6 text-center"
                style={{ background: `${color}0f`, border: `1px solid ${color}25` }}>
                <p className="text-sm text-zinc-500 mb-3">지금 바로 신청하세요!</p>
                <a
                  href={post.공식URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block px-8 py-3 rounded-xl text-white font-semibold hover:opacity-90 transition-opacity"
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
          </article>

          {/* ── 사이드바 ── */}
          <aside className="lg:w-64 space-y-4">
            <div
              className="rounded-2xl p-5"
              style={{
                background: "rgba(255,255,255,0.03)",
                border: `1px solid rgba(255,255,255,0.07)`,
                borderTop: `2px solid ${color}`,
              }}
            >
              <span
                className="text-xs font-semibold px-2.5 py-1 rounded-full mb-3 inline-block"
                style={{ backgroundColor: `${color}20`, color, border: `1px solid ${color}30` }}
              >
                {post.카테고리}
              </span>
              <h2 className="font-semibold text-zinc-200 text-sm mb-4 leading-snug">{post.제목}</h2>

              {post.지원금액 && (
                <div className="mb-3 pb-3 border-b border-white/[0.06]">
                  <p className="text-xs text-zinc-600 mb-1">지원금액</p>
                  <p className="font-semibold text-sm" style={{ color }}>{post.지원금액}</p>
                </div>
              )}

              {post.지원대상 && (
                <div className="mb-4">
                  <p className="text-xs text-zinc-600 mb-1">지원대상</p>
                  <p className="text-xs text-zinc-400 line-clamp-3 leading-relaxed">{post.지원대상}</p>
                </div>
              )}

              {(post.시도 || post.시군구) && (
                <div className="mb-3 pb-3 border-b border-white/[0.06]">
                  <p className="text-xs text-zinc-600 mb-1">지역</p>
                  <p className="text-xs text-zinc-400">
                    📍 {[post.시도, post.시군구].filter(Boolean).join(" ")}
                  </p>
                </div>
              )}

              {post.마감일 && post.마감일 !== "상시" ? (
                <div className="mb-4">
                  <p className="text-xs text-zinc-600 mb-1">마감일</p>
                  <p className="text-xs font-medium text-red-400">{post.마감일}</p>
                </div>
              ) : (
                <div className="mb-4">
                  <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">
                    상시 신청
                  </span>
                </div>
              )}

              {post.공식URL && (
                <a
                  href={post.공식URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block w-full text-center py-2.5 rounded-xl text-white font-semibold text-sm hover:opacity-90 transition-opacity"
                  style={{ backgroundColor: color }}
                >
                  신청하기 →
                </a>
              )}
            </div>

            <AdSlot slot="sidebar" />
          </aside>
        </div>
      </div>
    </div>
  );
}
