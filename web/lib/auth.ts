/**
 * NextAuth.js v5 설정
 * 이메일/비밀번호 + Google 소셜 로그인 지원
 */
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import bcrypt from "bcryptjs";
import { fetchRecords, createAirtable, updateAirtable, escapeAirtableString } from "./airtable";

const providers = [
  // 이메일 + 비밀번호 로그인
  Credentials({
    credentials: {
      email: { label: "이메일", type: "email" },
      password: { label: "비밀번호", type: "password" },
    },
    async authorize(credentials) {
      if (!credentials?.email || !credentials?.password) return null;

      const members = await fetchRecords(
        "Members",
        `{이메일}='${escapeAirtableString(credentials.email as string)}'`
      );
      if (!members.length) return null;

      const m = members[0].fields as Record<string, string | boolean>;
      if (!m.활성상태) return null;

      const passwordHash = m.비밀번호해시 as string;
      if (!passwordHash) return null;

      const ok = await bcrypt.compare(
        credentials.password as string,
        passwordHash
      );
      if (!ok) return null;

      await updateAirtable("Members", members[0].id, {
        마지막로그인: new Date().toISOString().split("T")[0],
      });

      return {
        id: members[0].id,
        email: m.이메일 as string,
        name: m.이름 as string,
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
        const exists = await fetchRecords(
          "Members",
          `{이메일}='${escapeAirtableString(user.email ?? "")}'`
        );
        if (!exists.length) {
          await createAirtable("Members", {
            이메일: user.email,
            이름: user.name,
            소셜공급자: "google",
            소셜ID: user.id,
            이메일알림: true,
            SMS알림: false,
            활성상태: true,
          });
        } else {
          // 마지막 로그인 업데이트
          await updateAirtable("Members", exists[0].id, {
            마지막로그인: new Date().toISOString().split("T")[0],
          });
        }
      }
      return true;
    },

    async jwt({ token, user }) {
      if (user) {
        token.airtableId = user.id;
      }
      return token;
    },

    async session({ session, token }) {
      if (session.user && token.airtableId) {
        // @ts-expect-error: NextAuth Session 타입 확장 — airtableId 추가
        session.user.airtableId = token.airtableId;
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
