import { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import AdSlot from "@/components/AdSlot";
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
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* 뒤로가기 */}
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 mb-6"
        >
          ← 전체 목록으로
        </Link>

        <div className="flex flex-col lg:flex-row gap-8">
          {/* ── 본문 영역 ── */}
          <article className="flex-1 min-w-0 space-y-4">
            <AdSlot slot="post-top" />

            {hasBlogContent ? (
              /* 블로그 HTML 렌더링 */
              <div
                className="prose prose-lg max-w-none bg-white rounded-2xl p-6 shadow-sm"
                dangerouslySetInnerHTML={{ __html: post.본문_HTML! }}
              />
            ) : (
              /* 폴백: 지원사업 데이터를 직접 포맷 */
              <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
                {/* 히어로 헤더 */}
                <div
                  className="p-8 text-white"
                  style={{ background: `linear-gradient(135deg, ${color}ee, ${color}aa)` }}
                >
                  <span className="text-xs font-bold bg-white/20 px-3 py-1 rounded-full">
                    {post.카테고리}
                  </span>
                  <h1 className="text-2xl font-bold mt-3 mb-4 leading-snug">
                    {post.제목}
                  </h1>
                  {post.지원금액 && (
                    <div className="bg-white/20 inline-block px-4 py-2 rounded-xl">
                      <p className="text-sm opacity-80">지원금액</p>
                      <p className="font-bold text-lg">{post.지원금액}</p>
                    </div>
                  )}
                </div>

                <div className="p-6 space-y-6">
                  {/* 지원 대상 */}
                  {post.지원대상 && (
                    <section>
                      <h2 className="flex items-center gap-2 font-bold text-gray-900 text-lg mb-3">
                        <span
                          className="w-1 h-5 rounded-full inline-block"
                          style={{ backgroundColor: color }}
                        />
                        지원 대상
                      </h2>
                      <div className="bg-gray-50 rounded-xl p-4 text-sm text-gray-700 leading-relaxed whitespace-pre-line">
                        {post.지원대상}
                      </div>
                    </section>
                  )}

                  {/* 신청 방법 */}
                  {post.신청방법 && (
                    <section>
                      <h2 className="flex items-center gap-2 font-bold text-gray-900 text-lg mb-3">
                        <span
                          className="w-1 h-5 rounded-full inline-block"
                          style={{ backgroundColor: color }}
                        />
                        신청 방법
                      </h2>
                      <div className="space-y-2">
                        {post.신청방법.split(/\n|(?=\d+\.)/).filter(Boolean).map((step, i) => (
                          <div key={i} className="flex items-start gap-3 bg-gray-50 rounded-xl p-3">
                            <span
                              className="flex-shrink-0 w-6 h-6 rounded-full text-white text-xs font-bold flex items-center justify-center mt-0.5"
                              style={{ backgroundColor: color }}
                            >
                              {i + 1}
                            </span>
                            <p className="text-sm text-gray-700 leading-relaxed">
                              {step.replace(/^\d+\.\s*/, "").trim()}
                            </p>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* 마감일 */}
                  {post.마감일 && post.마감일 !== "상시" ? (
                    <div className="flex items-center gap-3 p-4 bg-amber-50 rounded-xl border border-amber-100">
                      <span className="text-xl">📅</span>
                      <div>
                        <p className="text-xs text-amber-600 font-medium">신청 마감일</p>
                        <p className="font-bold text-amber-800">{post.마감일}</p>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3 p-4 bg-green-50 rounded-xl border border-green-100">
                      <span className="text-xl">✅</span>
                      <div>
                        <p className="text-xs text-green-600 font-medium">신청 기간</p>
                        <p className="font-bold text-green-800">상시 신청 가능</p>
                      </div>
                    </div>
                  )}

                  <AdSlot slot="post-mid" />

                  {/* CTA */}
                  {post.공식URL && (
                    <a
                      href={post.공식URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block w-full text-center py-4 rounded-2xl text-white font-bold text-base hover:opacity-90 transition-opacity"
                      style={{ backgroundColor: color }}
                    >
                      공식 사이트에서 신청하기 →
                    </a>
                  )}
                </div>
              </div>
            )}

            {/* 블로그 HTML이 있을 때도 맨 아래 CTA 버튼 */}
            {hasBlogContent && post.공식URL && (
              <div
                className="rounded-2xl p-6 text-center"
                style={{ backgroundColor: `${color}15` }}
              >
                <p className="text-sm text-gray-600 mb-3">지금 바로 신청하세요!</p>
                <a
                  href={post.공식URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block px-8 py-3 rounded-xl text-white font-bold hover:opacity-90 transition-opacity"
                  style={{ backgroundColor: color }}
                >
                  공식 사이트 바로가기 →
                </a>
              </div>
            )}

            {/* JSON-LD */}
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
          <aside className="lg:w-72 space-y-4">
            <div
              className="bg-white rounded-2xl shadow-sm p-5 border-t-4"
              style={{ borderColor: color }}
            >
              <span
                className="text-xs font-bold px-2.5 py-1 rounded-full text-white mb-3 inline-block"
                style={{ backgroundColor: color }}
              >
                {post.카테고리}
              </span>
              <h2 className="font-bold text-gray-900 text-base mb-4 leading-snug">
                {post.제목}
              </h2>

              {post.지원금액 && (
                <div className="mb-3 pb-3 border-b border-gray-100">
                  <p className="text-xs text-gray-500 mb-1">지원금액</p>
                  <p className="font-bold" style={{ color }}>{post.지원금액}</p>
                </div>
              )}

              {post.지원대상 && (
                <div className="mb-4">
                  <p className="text-xs text-gray-500 mb-1">지원대상</p>
                  <p className="text-sm text-gray-700 line-clamp-3">{post.지원대상}</p>
                </div>
              )}

              {(post.시도 || post.시군구) && (
                <div className="mb-3 pb-3 border-b border-gray-100">
                  <p className="text-xs text-gray-500 mb-1">지역</p>
                  <p className="text-sm text-gray-700">
                    📍 {[post.시도, post.시군구].filter(Boolean).join(" ")}
                  </p>
                </div>
              )}

              {post.마감일 && post.마감일 !== "상시" ? (
                <div className="mb-4">
                  <p className="text-xs text-gray-500 mb-1">마감일</p>
                  <p className="text-sm font-medium text-red-600">{post.마감일}</p>
                </div>
              ) : (
                <div className="mb-4">
                  <span className="text-xs text-green-600 bg-green-50 px-2 py-0.5 rounded-full font-medium">
                    상시 신청
                  </span>
                </div>
              )}

              {post.공식URL && (
                <a
                  href={post.공식URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block w-full text-center py-3 rounded-xl text-white font-semibold text-sm hover:opacity-90 transition-opacity"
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
