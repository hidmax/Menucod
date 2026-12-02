import type { GlobalRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";

import { logAuditSafe } from "@/lib/audit";
import { assertSecureAuthSecret } from "@/lib/auth/security";
import { loginSchema } from "@/lib/auth/validation";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { extractRequestMeta } from "@/lib/request-meta";

const LOGIN_RATE_LIMIT = 10;
const LOGIN_RATE_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_IP_RATE_LIMIT = 30;

/**
 * Хеш-заглушка для выравнивания времени ответа, когда email не найден.
 * Пароль от неё неизвестен; сравнение всегда ложно.
 */
const DUMMY_PASSWORD_HASH = "$2b$12$1SbcFKiInPA1j/Lr.ZLLvOk0.nVd8iQrZZrU5ThpVZ94HbocWlT/m";

function rateLimitKey(email: string): string {
  return `login:${email}`;
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: process.env.AUTH_SECRET,
  // trustHost включается Auth.js автоматически при заданном AUTH_URL.
  // В production AUTH_URL обязателен: иначе Auth.js отклонит запрос (UntrustedHost).
  session: {
    strategy: "jwt",
    maxAge: 7 * 24 * 60 * 60,
    updateAge: 24 * 60 * 60,
  },
  pages: {
    signIn: "/login",
  },
  providers: [
    Credentials({
      name: "Email и пароль",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Пароль", type: "password" },
      },
      async authorize(credentials, request) {
        assertSecureAuthSecret();
        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) return null;

        const { email, password } = parsed.data;
        const meta = extractRequestMeta(request.headers);
        const emailKey = rateLimitKey(email);
        const ipKey = meta.ip ? `login:ip:${meta.ip}` : null;

        // Reserve an attempt before bcrypt, including successful attempts.
        if (ipKey) {
          const ipLimit = await checkRateLimit(ipKey, LOGIN_IP_RATE_LIMIT, LOGIN_RATE_WINDOW_MS);
          if (!ipLimit.allowed) return null;
        }
        const accountLimit = await checkRateLimit(emailKey, LOGIN_RATE_LIMIT, LOGIN_RATE_WINDOW_MS);
        if (!accountLimit.allowed) return null;

        const user = await prisma.user.findFirst({
          where: { email },
          select: {
            id: true,
            email: true,
            name: true,
            passwordHash: true,
            globalRole: true,
            sessionVersion: true,
            deletedAt: true,
          },
        });

        if (!user || user.deletedAt) {
          // Не раскрываем, существует ли аккаунт, и не даём тайминговому оракулу.
          await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
          await logAuditSafe(null, "USER_LOGIN_FAILED", "User", user?.id ?? email, {
            email,
            reason: user?.deletedAt ? "deleted_account" : "unknown_email",
            ...meta,
          });
          return null;
        }

        const passwordValid = await bcrypt.compare(password, user.passwordHash);

        if (!passwordValid) {
          await logAuditSafe(user.id, "USER_LOGIN_FAILED", "User", user.id, {
            email,
            reason: "invalid_password",
            ...meta,
          });
          return null;
        }

        try {
          await prisma.user.update({
            where: { id: user.id },
            data: { lastLoginAt: new Date() },
          });
        } catch (error) {
          console.error("[auth] failed to update lastLoginAt", error);
        }

        await logAuditSafe(user.id, "USER_LOGIN_SUCCESS", "User", user.id, {
          email,
          ...meta,
        });

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.globalRole,
          sessionVersion: user.sessionVersion,
        };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      assertSecureAuthSecret();
      if (user) {
        token.role = user.role as GlobalRole;
        token.sessionVersion = user.sessionVersion;
      }
      return token;
    },
    session({ session, token }) {
      assertSecureAuthSecret();
      if (session.user && token.sub) {
        session.user.id = token.sub;
        session.user.role = (token.role as GlobalRole | undefined) ?? "CLIENT";
        session.user.sessionVersion =
          typeof token.sessionVersion === "number" ? token.sessionVersion : -1;
      }
      return session;
    },
    redirect({ url, baseUrl }) {
      // Разрешаем только относительные пути и URL того же origin.
      if (url.startsWith("/")) return `${baseUrl}${url}`;

      try {
        const target = new URL(url);
        if (target.origin === baseUrl) return url;
      } catch {
        // некорректный URL — уходим на baseUrl
      }

      return baseUrl;
    },
  },
});
