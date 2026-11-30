/**
 * 직접 신청해 본 사람들 이야기 — 웹에 공개된 신청 후기를 우리 말로 정리한 경험 정보.
 *
 * 공식 사실(금액·자격)과 섞이지 않게 게시물 아래쪽 별도 섹션에 두고, 개인 경험이라는 점을 분명히 적는다.
 * 후기마다 **"웹 후기"** 라고 적는다 — 회원이 쓴 글처럼 보이게 하지 않는다(2026-11-30).
 * 어느 사이트의 글인지(사이트 이름·원문 링크)는 싣지 않는다.
 * 같은 후기가 후기 게시판(/community)에도 글 한 건으로 올라가 있다 — 상세의 회원 후기 칸
 * (CommunityProgramReviews)은 그 글을 빼고 보여 주므로 한 화면에 두 번 나오지 않는다.
 *
 * **카드 어디를 눌러도 그 후기의 게시판 글로 간다**(2026-11-30) — `hrefs` 는 서버가 후기 원문 키로
 * 찾아 준 `{ 후기 주소: /community/[id] }` 다(lib/review-key.ts). 그 글을 아직 못 찾은 후기는
 * 예전처럼 글자만 보여 준다. 링크를 카드 위에 덮는 방식(stretched link)은 ProgramCard·CommunityPostCard 와 같다.
 */
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import Link from "next/link";
import { recentReviews, type ProgramReview } from "@/lib/program-guide";
import { josa } from "@/lib/seo";

/**
 * 글 위쪽(휴대폰)·오른쪽 카드(넓은 화면)에 두는 후기 미리보기 — 누르면 아래 후기 섹션으로 간다.
 *
 * 예전에는 첫 후기 문장을 그대로 3줄 보여 줬는데, 같은 문장이 바로 아래 후기 카드에서 또 나와
 * 한 글에서 두 번 읽히고 자동 생성 티가 났다. 미리보기에서는 문장을 빼고 무엇이 있는지만 알린다.
 */
export function ReviewTeaser({ reviews: all }: { reviews: ProgramReview[] }) {
  const reviews = recentReviews(all);
  if (!reviews.length) return null;
  return (
    <a href="#reviews" className="block">
      <Card variant="muted" padding={4}>
        <VStack gap={1}>
          <Text size="sm" weight="semibold">
            직접 신청해 본 사람들 이야기 <Text size="sm" weight="semibold" color="accent">{reviews.length}건</Text>
          </Text>
          <Text size="sm" color="secondary">걸린 기간, 막혔던 서류처럼 실제로 겪은 것을 웹 후기에서 정리했어요.</Text>
          <Text size="sm" weight="medium" color="accent">후기 모두 보기 ↓</Text>
        </VStack>
      </Card>
    </a>
  );
}

export default function ProgramReviews({
  reviews: all,
  name,
  hrefs,
}: {
  reviews: ProgramReview[];
  name: string;
  /** 후기 주소 → 게시판 글 주소 (서버가 lib/review-key.ts 로 맞춘다). 없으면 카드는 글자만 */
  hrefs?: Record<string, string>;
}) {
  const reviews = recentReviews(all);
  if (!reviews.length) return null;
  return (
    <section aria-labelledby="reviews">
      <Card variant="muted" padding={6}>
        <Heading level={2} id="reviews">직접 신청해 본 사람들 이야기</Heading>
        <Text as="p" display="block" size="sm" color="secondary">{josa(name, "을", "를")} 신청해 본 분들이 웹에 올린 후기를 정리했어요.</Text>
        <ul className="mt-4 space-y-3">
          {reviews.map((r) => {
            const href = hrefs?.[r.url];
            return (
              <li key={r.url}>
                <Card padding={4} className={href ? "card-hover group relative" : undefined}>
                  {/* 카드 전체를 덮는 링크 — 같은 후기가 게시판에도 글 한 건으로 올라가 있다 */}
                  {href && (
                    <Link
                      href={href}
                      aria-label={`${r.headline || "웹 후기"} — 게시판 글 보기`}
                      className="absolute inset-0 z-10 rounded-[var(--r-lg)]"
                    >
                      <span className="sr-only">게시판 글 보기</span>
                    </Link>
                  )}
                  <VStack gap={2}>
                    {r.headline && <Text as="p" display="block" size="sm" weight="semibold">{r.headline}</Text>}
                    <Text as="p" display="block" size="sm">{r.summary}</Text>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Text as="p" display="block" size="sm" color="secondary">웹 후기 · {r.date.replace("-", ".")}</Text>
                      {href && (
                        <span className="text-[13px] font-medium text-[var(--accent-dark)] transition-transform group-hover:translate-x-0.5">
                          게시판에서 보기 →
                        </span>
                      )}
                    </div>
                  </VStack>
                </Card>
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-2">
          <Text as="p" display="block" size="sm" color="secondary">
            개인 경험이라 지역·시기·상황에 따라 다를 수 있어요. 정확한 금액과 자격은 위의 공식 정보를 확인해 주세요.
          </Text>
          <Link
            href="/community?category=review"
            className="shrink-0 py-1 text-[13px] font-semibold text-[var(--accent-dark)] hover:underline hover:underline-offset-2"
          >
            후기 게시판에서 더 보기 →
          </Link>
        </div>
      </Card>
    </section>
  );
}
