/**
 * 게시판 글 하나 (/community/[id]).
 *
 * 비로그인에게는 본문 앞 2줄만 서버가 그리고, 나머지 본문·댓글은 로그인 회원이 되어야
 * API(/api/community/posts/[id])가 내려 준다. 잠근 글의 본문은 HTML 에도 들어가지 않는다.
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
      // 머리말만 공개하는 글은 검색 결과에 요약문으로만 남긴다 (전문은 회원 전용)
      ...(post.locked && { images: [{ url: `${SITE_URL}/og-default.png`, width: 1200, height: 630, alt: post.title }] }),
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
            ...(post.locked ? {} : { articleBody: post.body }),
          }),
        }}
      />
      <div className="mx-auto max-w-3xl px-4 py-8">
        <CommunityPostView post={post} comments={[]} />
      </div>
    </div>
  );
}
