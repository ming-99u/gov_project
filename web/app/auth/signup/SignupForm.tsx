"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { safeRedirect } from "@/lib/safe-url";
import AuthShell from "@/components/AuthShell";
import { VStack } from "@astryxdesign/core/VStack";
import { Text } from "@astryxdesign/core/Text";
import { Link as AxLink } from "@astryxdesign/core/Link";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { Card } from "@astryxdesign/core/Card";
import { Divider } from "@astryxdesign/core/Divider";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import SocialButtons from "@/components/SocialButtons";
import type { ProviderId } from "@/lib/oauth-providers";

export default function SignupForm({ enabled }: { enabled: ProviderId[] }) {
  const router = useRouter();
  // 가입 전에 있던 화면 (예: AI 상담에서 가입하러 옴) — 환영 창 "나중에 하기"가 여기로 돌려보낸다
  const next = safeRedirect(useSearchParams().get("callbackUrl"));
  const [form, setForm] = useState({ email: "", name: "", password: "", passwordConfirm: "" });
  /**
   * 개인정보를 받는 시점의 동의. 화면에서 항목을 나눠 받고 서버(api/auth/signup)도 같은 조건으로 검사한다.
   *  - age14   : 만 14세 이상 확인 (「개인정보 보호법」 제22조의2 — 만 14세 미만은 법정대리인 동의 필요, 이 서비스는 가입 불가)
   *  - terms   : 이용약관
   *  - privacy : 개인정보 수집·이용
   *  - overseas: 개인정보 국외 이전 (제28조의8 — 수집과 따로 받아야 한다)
   *  - marketing: 알림 수신 (선택)
   */
  const [agree, setAgree] = useState({ age14: false, terms: false, privacy: false, overseas: false, marketing: false });
  const allRequired = agree.age14 && agree.terms && agree.privacy && agree.overseas;
  const toggleAll = (on: boolean) =>
    setAgree({ age14: on, terms: on, privacy: on, overseas: on, marketing: on });
  const [error, setError]     = useState("");
  const [loading, setLoading] = useState(false);

  const set = (name: keyof typeof form) => (v: string) => setForm((prev) => ({ ...prev, [name]: v.slice(0, name === "email" || name === "name" ? 50 : undefined) }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (form.password !== form.passwordConfirm) { setError("비밀번호가 일치하지 않습니다"); return; }
    if (form.password.length < 8) { setError("비밀번호는 8자 이상이어야 합니다"); return; }
    if (!allRequired) { setError("필수 동의 항목을 모두 확인해 주세요"); return; }

    setLoading(true);
    const res = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: form.email, name: form.name || undefined, password: form.password,
        agreeTerms: agree.terms, agreePrivacy: agree.privacy,
        agreeOverseas: agree.overseas, agreeAge14: agree.age14,
        agreeMarketing: agree.marketing,
      }),
    });

    if (!res.ok) {
      const data = await res.json();
      setError(data.error || "회원가입에 실패했습니다");
      setLoading(false);
      return;
    }

    await signIn("credentials", { email: form.email, password: form.password, redirect: false });
    router.push(`/mypage?welcome=true${next !== "/" ? `&next=${encodeURIComponent(next)}` : ""}`);
  };

  return (
    <AuthShell title="무료로 가입하고 맞춤 알림을 받으세요">
      <SocialButtons enabled={enabled} callbackUrl={next === "/" ? "/me" : next} />
      {enabled.length > 0 && (
        <Text size="sm" color="secondary">
          소셜 계정으로 시작하면 <AxLink href="/terms" hasUnderline color="inherit">이용약관</AxLink>·{" "}
          <AxLink href="/privacy" hasUnderline color="inherit">개인정보 수집·이용</AxLink>·{" "}
          <AxLink href="/privacy#overseas" hasUnderline color="inherit">개인정보 국외 이전</AxLink>에 동의하고,
          만 14세 이상임을 확인한 것으로 봐요.
        </Text>
      )}
      {enabled.length > 0 && <Divider label="또는 이메일로 가입" />}

      <form onSubmit={handleSubmit}>
        <VStack gap={3}>
          <TextInput label="이메일" type="email" autoComplete="email" value={form.email} onChange={set("email")} placeholder="your@email.com" />
          <TextInput label="이름" autoComplete="name" value={form.name} onChange={set("name")} placeholder="알림에서 부를 이름 (선택)" />
          <TextInput label="비밀번호 (8자 이상)" type="password" autoComplete="new-password" value={form.password} onChange={set("password")} placeholder="••••••••" />
          <TextInput label="비밀번호 확인" type="password" autoComplete="new-password" value={form.passwordConfirm} onChange={set("passwordConfirm")} placeholder="••••••••" />

          <Card variant="muted" padding={3}>
            <VStack gap={2} as="fieldset">
              <legend className="sr-only">약관·개인정보 동의</legend>
              <CheckboxInput label="모두 동의해요" value={agree.age14 && agree.terms && agree.privacy && agree.overseas && agree.marketing} onChange={toggleAll} />
              <Divider />
              <HStack gap={2} align="start" justify="between">
                <CheckboxInput label="[필수] 만 14세 이상이에요" value={agree.age14} onChange={(v) => setAgree((a) => ({ ...a, age14: v }))} />
              </HStack>
              <HStack gap={2} align="start" justify="between">
                <CheckboxInput label="[필수] 이용약관에 동의해요" value={agree.terms} onChange={(v) => setAgree((a) => ({ ...a, terms: v }))} />
                <span className="shrink-0 whitespace-nowrap"><AxLink href="/terms" target="_blank" size="sm" hasUnderline color="secondary">보기</AxLink></span>
              </HStack>
              <HStack gap={2} align="start" justify="between">
                <CheckboxInput label="[필수] 개인정보 수집·이용에 동의해요" value={agree.privacy} onChange={(v) => setAgree((a) => ({ ...a, privacy: v }))} />
                <span className="shrink-0 whitespace-nowrap"><AxLink href="/privacy" target="_blank" size="sm" hasUnderline color="secondary">보기</AxLink></span>
              </HStack>
              <HStack gap={2} align="start" justify="between">
                <CheckboxInput label="[필수] 개인정보 국외 이전에 동의해요" description="데이터 보관은 Supabase 호주(ap-southeast-2) 리전, 메일 발송은 미국 Resend로 처리돼요." value={agree.overseas} onChange={(v) => setAgree((a) => ({ ...a, overseas: v }))} />
                <span className="shrink-0 whitespace-nowrap"><AxLink href="/privacy#overseas" target="_blank" size="sm" hasUnderline color="secondary">보기</AxLink></span>
              </HStack>
              <HStack gap={2} align="start" justify="between">
                <CheckboxInput label="[선택] 새 지원·마감 알림을 이메일로 받을게요" value={agree.marketing} onChange={(v) => setAgree((a) => ({ ...a, marketing: v }))} />
              </HStack>
            </VStack>
          </Card>

          {error && <Banner status="error" title={error} />}
          <Button type="submit" variant="primary" size="lg" width="100%" label={loading ? "가입 중..." : "무료 회원가입"} isDisabled={loading || !allRequired} />
        </VStack>
      </form>

      <Text size="sm" color="secondary" justify="center" display="block">
        이미 계정이 있으신가요?{" "}
        <AxLink href={`/auth/login${next === "/" ? "" : `?callbackUrl=${encodeURIComponent(next)}`}`} weight="medium">로그인</AxLink>
      </Text>
    </AuthShell>
  );
}
