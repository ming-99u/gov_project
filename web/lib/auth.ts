/**
 * NextAuth.js v5 설정 (Supabase members)
 * 이메일/비밀번호 + Google 소셜 로그인 지원
 */
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import bcrypt from "bcryptjs";
import { findMemberByEmail, createMember, touchMemberLogin } from "./db";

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
  // Google 소셜 로그인 (크레덴셜이 설정된 경우에만)
  ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    ? [Google({
        clientId: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      })]
    : []),
];

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  trustHost: true,

  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider === "google") {
        const email = user.email ?? "";
        if (!email) return false;

        const existing = await findMemberByEmail(email);
        if (!existing) {
          await createMember({
            email,
            name: user.name ?? "",
            socialProvider: "google",
            socialId: user.id ?? null,
          });
        } else {
          await touchMemberLogin(existing.id);
        }
      }
      return true;
    },

    async jwt({ token, user, account }) {
      // Credentials 로그인은 user.id 가 곧 members.id
      if (user && account?.provider !== "google") {
        token.memberId = user.id;
      }
      // Google 로그인은 이메일로 members.id 를 다시 찾습니다
      if (account?.provider === "google" && token.email) {
        const member = await findMemberByEmail(token.email);
        if (member) token.memberId = member.id;
      }
      return token;
    },

    async session({ session, token }) {
      if (session.user && token.memberId) {
        // @ts-expect-error: NextAuth Session 타입 확장 — memberId 추가
        session.user.memberId = token.memberId;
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
