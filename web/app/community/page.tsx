/**
 * 회원 후기·꿀팁 & 질문 게시판 (/community).
 *
 * 첫 그림은 서버가 **비로그인 판**(제목 + 본문 앞 2줄)으로 그려 둔다 — 검색 유입과 첫 화면 속도 때문.
 * 로그인 상태·전체 본문·작성 폼은 CommunityBoard 가 브라우저에서 API 로 받아 덮는다.
 * 그래서 이 페이지는 회원별로 달라지지 않고(ISR 60초) 캐시 페이지로 남는다.
 */
import { Breadcrumbs, BreadcrumbItem } from "@astryxdesign/core/Breadcrumbs";
import type { Metadata } from "next";
import CommunityBoard from "@/components/CommunityBoard";
import { listBoardPosts } from "@/lib/community";
import { SITE_NAME, SITE_URL } from "@/lib/site";

// 5분마다 새로 만들고 그 사이에는 만들어 둔 페이지를 보낸다 (ISR)
// 60초였을 때는 매분 재생성이 요청 안에서 일어나 Workers 무료 플랜 CPU 10ms 를 넘겼다 —
// 글 목록은 5분이면 충분하고, 재생성은 open-next.config.ts 의 큐가 요청 밖에서 한다
export const revalidate = 300;

const TITLE = "후기·꿀팁 & 질문 — 정부지원사업 신청 경험과 답변";
const DESCRIPTION =
  "정부지원사업을 신청하며 겪은 결과·소요기간·막혔던 서류와 자격·서류 질문을 모았어요. 공개된 후기를 정리한 글과 회원이 직접 쓴 글이 함께 있고, 로그인하면 글과 댓글을 끝까지 볼 수 있어요.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/community` },
  openGraph: { title: TITLE, description: DESCRIPTION, url: `${SITE_URL}/community`, siteName: SITE_NAME, locale: "ko_KR" },
};

export default async function CommunityPage() {
  // 테이블이 아직 없어도(025 실행 전) 화면은 뜬다 — 빈 목록 + ready:false
  const initial = await listBoardPosts({ limit: 20 }, { memberId: null }).catch(() => ({
    items: [], lockedCount: 0, total: 0, ready: false,
  }));

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="mx-auto max-w-3xl px-4 py-8">
        <div className="mb-4">
          <Breadcrumbs label="경로" separator="›" variant="supporting">
          <BreadcrumbItem href="/">홈</BreadcrumbItem>
<BreadcrumbItem isCurrent>회원 후기·질문</BreadcrumbItem>
        </Breadcrumbs>
        </div>
        <CommunityBoard initial={initial} />
      </div>
    </div>
  );
}
