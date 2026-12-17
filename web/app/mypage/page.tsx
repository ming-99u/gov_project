"use client";

/**
 * 찜·알림 설정 — 실제 알림에 쓰이는 설정만 모은 곳
 *  - 찜한 지원: 마감 7일 전·하루 전 알림 대상 (bookmarks)
 *  - 알림 받기: 이메일(members.email_notify)·브라우저 알림(push_subscriptions)
 *  - 새 지원사업 알림 조건: 맞춤 혜택(/me)에 저장한 조건(user_profiles)을 그대로 쓴다
 */
import { Button } from "@astryxdesign/core/Button";
import { dotJoin } from "@/lib/site";
import { Banner } from "@astryxdesign/core/Banner";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Link as AxLink } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import BookmarkList from "@/components/BookmarkList";
import NoPrefetchLink from "@/components/NoPrefetchLink";
import NotifySettings from "@/components/NotifySettings";
import DeleteAccount from "@/components/DeleteAccount";
import { safeRedirect } from "@/lib/safe-url";
import { koreanAge } from "@/lib/age";

interface Profile {
  householdSize: number;
  birthDate: string | null;
  region: string | null;
  district: string | null;
  conditions: string[];
}

export default function MyPage() {
  const { status } = useSession();
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined); // undefined = 불러오는 중
  const [showWelcome, setShowWelcome] = useState(false);
  const [afterWelcome, setAfterWelcome] = useState("/");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("welcome") === "true") {
      setShowWelcome(true);
      setAfterWelcome(safeRedirect(params.get("next")));
      // 새로고침해도 환영 창이 다시 뜨지 않게 주소에서 지운다
      window.history.replaceState(null, "", "/mypage");
    }
  }, []);

  useEffect(() => {
    if (status !== "authenticated") return;
    fetch("/api/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setProfile(d?.profile ?? null))
      .catch(() => setProfile(null));
  }, [status, router]);

  if (status === "loading") {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center">
        <Text color="secondary">로딩 중...</Text>
      </div>
    );
  }

  // 비회원 — 브라우저에 찜해 둔 목록은 보여 주고, 알림은 로그인으로 안내한다 ("저장했다" 고 해 놓고 볼 곳이 없던 문제)
  if (status === "unauthenticated") {
    return (
      <div className="min-h-screen bg-[var(--bg)]">
        <div className="max-w-xl mx-auto px-4 py-8 space-y-4">
          <div className="mb-6">
            <Heading level={1}>찜한 지원</Heading>
            <Text as="p" display="block" color="secondary" className="mt-1">이 브라우저에 찜해 둔 지원이에요.</Text>
          </div>
          <BookmarkList />
          <Banner
            status="info"
            collapsible={false}
            title="로그인하면 마감 전에 알려드려요"
            description="찜한 지원의 마감 7일 전·하루 전 알림, 내 조건에 맞는 새 지원 알림을 이메일·브라우저로 받을 수 있어요. 지금 찜한 목록은 로그인하면 계정으로 옮겨져요."
          >
            <HStack gap={2}>
              <Button label="로그인" variant="primary" href="/auth/login?callbackUrl=/mypage" as={NoPrefetchLink} />
              <Button label="회원가입" variant="secondary" href="/auth/signup?callbackUrl=/mypage" as={NoPrefetchLink} />
            </HStack>
          </Banner>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      {showWelcome && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-[var(--text)]/40 backdrop-blur-sm" />
          <Card elevation="high" padding={6} className="relative z-10 w-full max-w-md">
            <div className="text-center mb-6">
              <div className="text-4xl mb-3">🎉</div>
              <Heading level={2} justify="center">가입을 환영합니다!</Heading>
              <Text as="p" display="block" color="secondary" justify="center" className="mt-1.5">
                알림을 켜 두면 놓치기 쉬운 마감과<br />내 조건에 맞는 새 지원을 알려드려요
              </Text>
            </div>
            <div className="space-y-2 mb-6">
              {[
                { e: "♡", t: "찜한 지원 마감 알림", d: "마감 7일 전과 하루 전에 알려드려요" },
                { e: "✦", t: "내 조건에 맞는 새 지원", d: "맞춤 혜택에 조건을 저장하면 새 공고를 골라 알려드려요" },
                { e: "🔔", t: "이메일 · 브라우저 알림", d: "원하는 방법으로 받을 수 있어요" },
              ].map((item) => (
                <Card key={item.t} variant="muted" padding={3}>
                  <HStack gap={3} align="start">
                    <span className="text-lg mt-0.5 w-5 text-center text-[var(--accent)]">{item.e}</span>
                    <div>
                      <Text as="p" display="block" weight="medium">{item.t}</Text>
                      <Text as="p" display="block" size="sm" color="secondary">{item.d}</Text>
                    </div>
                  </HStack>
                </Card>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button
                label="나중에 하기"
                variant="secondary"
                size="lg"
                width="100%"
                onClick={() => { setShowWelcome(false); router.push(afterWelcome); }}
              />
              <Button label="지금 설정하기 →" variant="primary" size="lg" width="100%" onClick={() => setShowWelcome(false)} />
            </div>
          </Card>
        </div>
      )}

      <div className="max-w-xl mx-auto px-4 py-8 space-y-4">
        <div className="mb-6">
          <Heading level={1}>찜·알림 설정</Heading>
          <Text as="p" display="block" color="secondary" className="mt-1">찜한 지원의 마감과, 내 조건에 맞는 새 지원을 알려드려요</Text>
        </div>

        {/* 찜한 지원 — 마감 임박 알림 대상 */}
        <BookmarkList />

        {/* 알림 받는 방법 — 실제 발송에 쓰이는 설정 */}
        <NotifySettings />

        {/* 새 지원사업 알림 조건 — 맞춤 혜택 조건을 그대로 쓴다 */}
        <Card elevation="low" padding={5}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3">
            <Heading level={3} accessibilityLevel={2}>새 지원사업 알림 조건</Heading>
            <span className="shrink-0">
              <AxLink href="/me" weight="semibold">
                {profile ? "조건 수정하기 →" : "조건 저장하기 →"}
              </AxLink>
            </span>
          </div>
          <Text as="p" display="block" size="sm" color="secondary">
            맞춤 혜택에서 저장한 조건으로 새 공고를 골라 알려드려요.
          </Text>
          <Card variant="muted" padding={3} className="mt-3">
            {profile === undefined ? (
              <Text color="secondary">불러오는 중…</Text>
            ) : profile ? (
              <Text>{profileSummary(profile)}</Text>
            ) : (
              <Text color="secondary">아직 저장한 조건이 없어요. 조건을 저장해야 새 지원 알림을 받을 수 있어요.</Text>
            )}
          </Card>
        </Card>

        {/* 회원 탈퇴 — 눌러야 펼쳐진다 */}
        <DeleteAccount />
      </div>
    </div>
  );
}

function profileSummary(p: Profile): string {
  const parts = [
    p.region ? [p.region, p.district].filter(Boolean).join(" ") : "지역 미선택(지역 상관없이)",
    koreanAge(p.birthDate) !== null ? `만 ${koreanAge(p.birthDate)}세` : null,
    `${p.householdSize || 1}인 가구`,
    p.conditions.length ? `해당 조건 ${p.conditions.length}개` : null,
  ];
  return dotJoin(parts);
}
