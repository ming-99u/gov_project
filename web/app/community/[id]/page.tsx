/**
 * 게시판 글 하나 (/community/[id]).
 *
 * 2026-11-30 부터 누구나 본문 전문과 댓글을 읽는다 — 첫 HTML 에 글 본문이 그대로 들어가고, 검색에도 본문이 남다.
 * 댓글은 첫 HTML 에 넣지 않고 화면이 API(/api/community/posts/[id])로 받아 그린다(ISR 재생성 CPU 를 아끼려고).
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CommunityPostView from "@/components/CommunityPostView";
import { getCommunityPost } from "@/lib/community";
import { isUuid, shortDate } from "@/lib/community-rules";
import { SITE_NAME, SITE_URL } from "@/lib/site";

// 5분마다 새로 만든다 — 글 하나도 매 요청 SSR 하면 Workers CPU 10ms 를 쉽게 넘긴다 (/community 와 같은 기준)
export const revalidate = 300;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  if (!isUuid(id)) return { title: "글을 찾을 수 없어요" };
  const found = await getCommunityPost(id, { memberId: null }).catch(() => null);
  if (!found) return { title: "글을 찾을 수 없어요" };
  const { post } = found;
  const description = post.excerpt || post.body || `${post.author} 님이 남긴 ${post.title}`;
  const url = `${SITE_URL}/community/${post.id}`;
  return {
    title: post.title,
    description: description.slice(0, 150),
    alternates: { canonical: url },
    openGraph: {
      title: post.title,
      description: description.slice(0, 150),
      type: "article",
      url,
      siteName: SITE_NAME,
      locale: "ko_KR",
    },
  };
}

export default async function CommunityPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const found = await getCommunityPost(id, { memberId: null }).catch(() => null);
  if (!found) notFound();
  const { post } = found;

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "DiscussionForumPosting",
            headline: post.title,
            datePublished: `${shortDate(post.createdAt).replace(/\./g, "-")}`,
            author: { "@type": "Person", name: post.author },
            publisher: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
            url: `${SITE_URL}/community/${post.id}`,
            articleBody: post.body,
          }),
        }}
      />
      <div className="mx-auto max-w-3xl px-4 py-8">
        <CommunityPostView post={post} comments={[]} />
      </div>
    </div>
  );
}
