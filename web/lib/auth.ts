/**
 * NextAuth.js v5 설정 (Supabase members)
 * 이메일/비밀번호 + Google 소셜 로그인 지원
 */
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import Kakao from "next-auth/providers/kakao";
import Naver from "next-auth/providers/naver";
import bcrypt from "bcryptjs";
import { isAdminEmail } from "./admin-email";
import {
  findMemberByEmail,
  findMemberBySocial,
  createMember,
  touchMemberLogin,
} from "./db";
import type { ProviderId } from "./oauth-providers";

/** 키가 둘 다 있어야 그 provider 를 켠다 */
function configured(idKey: string, secretKey: string): boolean {
  return !!process.env[idKey] && !!process.env[secretKey];
}

/** 서버·클라이언트가 같은 판단을 하도록 노출 */
export function enabledProviders(): ProviderId[] {
  const list: ProviderId[] = [];
  if (configured("KAKAO_CLIENT_ID", "KAKAO_CLIENT_SECRET")) list.push("kakao");
  if (configured("NAVER_CLIENT_ID", "NAVER_CLIENT_SECRET")) list.push("naver");
  if (configured("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET")) list.push("google");
  return list;
}

const providers = [
  // 이메일 + 비밀번호 로그인
  Credentials({
    credentials: {
      email: { label: "이메일", type: "email" },
      password: { label: "비밀번호", type: "password" },
    },
    async authorize(credentials) {
      if (!credentials?.email || !credentials?.password) return null;

      const member = await findMemberByEmail(credentials.email as string);
      if (!member) return null;
      if (member.active === false) return null;
      if (!member.password_hash) return null;

      const ok = await bcrypt.compare(
        credentials.password as string,
        member.password_hash
      );
      if (!ok) return null;

      await touchMemberLogin(member.id);

      return {
        id: member.id,
        email: member.email,
        name: member.name ?? "",
      };
    },
  }),

  // 소셜 — 키가 설정된 것만 켠다
  ...(configured("KAKAO_CLIENT_ID", "KAKAO_CLIENT_SECRET")
    ? [Kakao({
        clientId: process.env.KAKAO_CLIENT_ID!,
        clientSecret: process.env.KAKAO_CLIENT_SECRET!,
      })]
    : []),
  ...(configured("NAVER_CLIENT_ID", "NAVER_CLIENT_SECRET")
    ? [Naver({
        clientId: process.env.NAVER_CLIENT_ID!,
        clientSecret: process.env.NAVER_CLIENT_SECRET!,
      })]
    : []),
  ...(configured("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET")
    ? [Google({
        clientId: process.env.GOOGLE_CLIENT_ID!,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      })]
    : []),
];

const SOCIAL_PROVIDERS = new Set(["kakao", "naver", "google"]);

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  trustHost: true,

  callbacks: {
    /**
     * 소셜 로그인 사용자를 members 에 연결한다.
     *
     * 카카오는 이메일 제공이 선택 동의라 없을 수 있다. 그래서 신원 확인을
     * 이메일 → 소셜ID 순으로 시도하고, 둘 다 없으면 소셜ID로 새로 만든다.
     * 이메일 없는 계정은 웹푸시로만 알림이 가고, 나중에 마이페이지에서
     * 이메일을 채우면 메일 알림이 열린다.
     */
    async signIn({ user, account }) {
      if (!account || !SOCIAL_PROVIDERS.has(account.provider)) return true;

      const provider = account.provider;
      const socialId = account.providerAccountId || user.id || "";
      const email = user.email || null;

      try {
        let member = email ? await findMemberByEmail(email) : null;
        if (!member && socialId) {
          member = await findMemberBySocial(provider, socialId);
        }

        if (!member) {
          if (!email && !socialId) return false; // 신원을 특정할 수 없으면 거부
          await createMember({
            email,
            name: user.name ?? "",
            socialProvider: provider,
            socialId: socialId || null,
            agreedAt: new Date().toISOString(), // 로그인 버튼 위 고지에 동의하고 진행한 시각
            marketingAgreedAt: null, // 알림은 마이페이지에서 켠다 (선택 동의)
          });
        } else {
          await touchMemberLogin(member.id);
        }
        return true;
      } catch (err) {
        console.error("[auth signIn] 회원 연결 실패:", err);
        return false;
      }
    },

    async jwt({ token, user, account }) {
      // Credentials 로그인은 user.id 가 곧 members.id
      if (user && (!account || !SOCIAL_PROVIDERS.has(account.provider))) {
        token.memberId = user.id;
        return token;
      }

      // 소셜은 로그인 직후 한 번만 members.id 를 찾아 토큰에 심는다
      if (account && SOCIAL_PROVIDERS.has(account.provider)) {
        try {
          const socialId = account.providerAccountId || "";
          const email = user?.email || token.email || null;
          const member =
            (email ? await findMemberByEmail(email as string) : null) ??
            (socialId ? await findMemberBySocial(account.provider, socialId) : null);
          if (member) {
            token.memberId = member.id;
            if (member.email) token.email = member.email;
          }
        } catch (err) {
          console.error("[auth jwt] memberId 조회 실패:", err);
        }
      }
      return token;
    },

    async session({ session, token }) {
      if (session.user && token.memberId) {
        // @ts-expect-error: NextAuth Session 타입 확장 — memberId 추가
        session.user.memberId = token.memberId;
      }
      if (session.user) {
        // 운영자 여부 — 화면에 '운영자' 링크를 보여 줄지만 결정한다. 실제 접근 제어는 서버(lib/admin.ts)가 한다
        // @ts-expect-error: NextAuth Session 타입 확장 — isAdmin 추가
        session.user.isAdmin = isAdminEmail(session.user.email);
      }
      return session;
    },
  },

  pages: {
    signIn: "/auth/login",
    error: "/auth/login",
  },

  session: {
    strategy: "jwt",
  },
});
