/**
 * 회원 후기·꿀팁 & 질문 게시판 (/community).
 *
 * 첫 그림은 서버가 **비로그인 판**(제목 + 본문 앞 2줄)으로 그려 둔다 — 검색 유입과 첫 화면 속도 때문.
 * 로그인 상태·전체 본문·작성 폼은 CommunityBoard 가 브라우저에서 API 로 받아 덮는다.
 * 그래서 이 페이지는 회원별로 달라지지 않고(ISR 60초) 캐시 페이지로 남는다.
 */
import type { Metadata } from "next";
import Link from "next/link";
import CommunityBoard from "@/components/CommunityBoard";
import { listBoardPosts } from "@/lib/community";
import { SITE_NAME, SITE_URL } from "@/lib/site";

export const revalidate = 60;

const TITLE = "회원 후기·꿀팁 & 질문 — 실제 신청 경험과 답변";
const DESCRIPTION =
  "정부지원사업을 직접 신청해 본 회원들의 후기와 꿀팁(결과·소요기간·막혔던 서류), 그리고 자격·서류 질문과 답변을 모았어요. 로그인하면 글과 댓글을 끝까지 볼 수 있어요.";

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
        <nav aria-label="경로" className="mb-4 text-[13.5px] text-[var(--text-subtle)]">
          <Link href="/" className="hover:text-[var(--text)]">홈</Link>
          <span className="mx-1.5">›</span>
          <span className="text-[var(--text-muted)]">회원 후기·질문</span>
        </nav>
        <CommunityBoard initial={initial} />
      </div>
    </div>
  );
}
