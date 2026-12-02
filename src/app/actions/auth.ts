"use server";

import { randomBytes } from "node:crypto";

import { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { AuthError as AuthJsError } from "next-auth";
import { redirect } from "next/navigation";
import { after } from "next/server";

import { signIn, signOut } from "@/auth";
import { logAudit, logAuditSafe } from "@/lib/audit";
import { getAppUrl } from "@/lib/app-url";
import { getCurrentUser } from "@/lib/auth/guards";
import type { AuthFormState } from "@/lib/auth/form-state";
import { generatePasswordResetToken, hashPasswordResetToken } from "@/lib/auth/tokens";
import {
  fieldErrorsFromZod,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from "@/lib/auth/validation";
import { isEmailConfigured, sendPasswordResetEmail } from "@/lib/email";
import { prisma } from "@/lib/prisma";
import { PRIVACY_POLICY_VERSION } from "@/lib/privacy";
import { checkRateLimit } from "@/lib/rate-limit";
import { getRequestMeta } from "@/lib/request-meta";

const REGISTRATION_LIMIT = 5;
const REGISTRATION_WINDOW_MS = 60 * 60 * 1000;
const RESET_REQUEST_LIMIT = 3;
const RESET_REQUEST_WINDOW_MS = 15 * 60 * 1000;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

function safeNextPath(value: FormDataEntryValue | null): string {
  if (typeof value !== "string") return "/dashboard";
  const trimmed = value.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return "/dashboard";
  if (trimmed.startsWith("/api/auth")) return "/dashboard";
  return trimmed.slice(0, 200);
}

function generateReferralCode(role: "AGENT" | "PARTNER"): string {
  const prefix = role === "AGENT" ? "AG" : "PT";
  return `${prefix}-${randomBytes(5).toString("hex").toUpperCase()}`;
}

function isUniqueConstraintError(error: unknown): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

function uniqueTarget(error: Prisma.PrismaClientKnownRequestError): string[] {
  const target = error.meta?.target;
  return Array.isArray(target) ? target.map(String) : [];
}

class ResetTokenRaceError extends Error {}

export async function registerAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = registerSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      status: "error",
      message: "Проверьте отмеченные поля.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }

  const { name, email, password, role, ref } = parsed.data;
  const meta = await getRequestMeta();

  const registrationLimit = await checkRateLimit(
    `register:${meta.ip ?? "unknown"}`,
    REGISTRATION_LIMIT,
    REGISTRATION_WINDOW_MS,
  );

  if (!registrationLimit.allowed) {
    return {
      status: "error",
      message: "Слишком много попыток регистрации с этого адреса. Попробуйте позже.",
    };
  }

  let referredByUserId: string | null = null;

  if (ref) {
    const referrer = await prisma.user.findFirst({
      where: {
        referralCode: ref,
        deletedAt: null,
        globalRole: { in: ["OWNER", "AGENT", "PARTNER"] },
      },
      select: { id: true },
    });

    if (!referrer) {
      return {
        status: "error",
        message: "Реферальный код не найден.",
        fieldErrors: { ref: ["Реферальный код не найден или больше не действует."] },
      };
    }

    referredByUserId = referrer.id;
  }

  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });

  if (existing) {
    return {
      status: "error",
      message: "Аккаунт с таким email уже существует.",
      fieldErrors: { email: ["Аккаунт с таким email уже зарегистрирован."] },
    };
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const referralCode = role === "CLIENT" ? null : generateReferralCode(role);
  const consentAcceptedAt = new Date();

  try {
    await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name,
          email,
          passwordHash,
          globalRole: role,
          referralCode,
          consentAcceptedAt,
          consentVersion: PRIVACY_POLICY_VERSION,
          referredByUserId,
        },
        select: { id: true },
      });

      await logAudit(
        user.id,
        "USER_REGISTERED",
        "User",
        user.id,
        {
          role,
          consentVersion: PRIVACY_POLICY_VERSION,
          referralCode,
          referredByUserId,
          ...meta,
        },
        tx,
      );
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const target = uniqueTarget(error);

      if (target.includes("email")) {
        return {
          status: "error",
          message: "Аккаунт с таким email уже существует.",
          fieldErrors: { email: ["Аккаунт с таким email уже зарегистрирован."] },
        };
      }

      return {
        status: "error",
        message: "Не удалось создать аккаунт. Попробуйте ещё раз.",
      };
    }

    throw error;
  }

  try {
    // signIn устанавливает cookie сессии и выбрасывает redirect на /dashboard.
    await signIn("credentials", {
      email,
      password,
      redirectTo: "/dashboard",
    });
  } catch (error) {
    if (error instanceof AuthJsError) {
      redirect("/login?registered=1");
    }
    throw error;
  }

  return { status: "success", message: "Аккаунт создан." };
}

export async function loginAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      status: "error",
      message: "Проверьте email и пароль.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }

  const { email, password, next } = parsed.data;

  try {
    await signIn("credentials", {
      email,
      password,
      redirectTo: safeNextPath(next ?? null),
    });
  } catch (error) {
    // Не раскрываем, существует ли аккаунт и что именно неверно.
    if (error instanceof AuthJsError) {
      return {
        status: "error",
        message: "Неверный email или пароль.",
      };
    }
    throw error;
  }

  return { status: "success" };
}

export async function logoutAction(): Promise<void> {
  const user = await getCurrentUser();
  const meta = await getRequestMeta();

  if (user) {
    await logAuditSafe(user.id, "USER_LOGOUT", "User", user.id, meta);
  }

  await signOut({ redirectTo: "/" });
}

export async function requestPasswordResetAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = forgotPasswordSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      status: "error",
      message: "Введите корректный email.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }

  const { email } = parsed.data;
  const meta = await getRequestMeta();
  const emailLimit = await checkRateLimit(
    `reset:email:${email}`,
    RESET_REQUEST_LIMIT,
    RESET_REQUEST_WINDOW_MS,
  );
  const ipLimit = meta.ip
    ? await checkRateLimit(`reset:ip:${meta.ip}`, 10, RESET_REQUEST_WINDOW_MS)
    : { allowed: true };

  const genericSuccess: AuthFormState = {
    status: "success",
    message: "Если аккаунт с таким email существует, мы отправили ссылку для сброса пароля.",
  };

  if (!emailLimit.allowed || !ipLimit.allowed) {
    // Не подтверждаем существование аккаунта и не даём спамить письмами.
    return genericSuccess;
  }

  const user = await prisma.user.findFirst({
    where: { email, deletedAt: null },
    select: { id: true, email: true, name: true },
  });

  if (!user) {
    await logAuditSafe(null, "PASSWORD_RESET_REQUESTED", "Auth", "unknown", {
      found: false,
      ...meta,
    });
    return genericSuccess;
  }

  const token = generatePasswordResetToken();
  const tokenHash = hashPasswordResetToken(token);
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

  await prisma.$transaction(async (tx) => {
    await tx.passwordResetToken.deleteMany({ where: { userId: user.id } });
    await tx.passwordResetToken.create({
      data: { userId: user.id, tokenHash, expiresAt },
    });
    await logAudit(
      user.id,
      "PASSWORD_RESET_REQUESTED",
      "User",
      user.id,
      { expiresAt: expiresAt.toISOString(), ...meta },
      tx,
    );
  });

  const resetUrl = `${getAppUrl()}/reset-password?token=${encodeURIComponent(token)}`;

  if (!isEmailConfigured() && process.env.NODE_ENV !== "production") {
    console.warn(`[auth] SMTP не настроен. Dev-ссылка для ${user.email}: ${resetUrl}`);
    return { ...genericSuccess, devResetUrl: resetUrl };
  }

  // Не делаем время SMTP-доставки индикатором существования email.
  after(async () => {
    try {
      await sendPasswordResetEmail({
        to: user.email,
        name: user.name,
        resetUrl,
      });
    } catch (error) {
      console.error("[auth] failed to send password reset email", error);
      await logAuditSafe(user.id, "PASSWORD_RESET_EMAIL_FAILED", "User", user.id, {
        ...meta,
      });
    }
  });

  return genericSuccess;
}

export async function resetPasswordAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = resetPasswordSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      status: "error",
      message: "Проверьте пароль.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }

  const { token, password } = parsed.data;
  const tokenHash = hashPasswordResetToken(token);
  const meta = await getRequestMeta();
  const now = new Date();

  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      userId: true,
      expiresAt: true,
      usedAt: true,
      user: { select: { deletedAt: true } },
    },
  });

  const invalidMessage: AuthFormState = {
    status: "error",
    message: "Ссылка для сброса пароля недействительна или истекла. Запросите новую.",
  };

  if (!record || record.usedAt || record.expiresAt <= now || record.user.deletedAt) {
    return invalidMessage;
  }

  const passwordHash = await bcrypt.hash(password, 12);

  try {
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.passwordResetToken.updateMany({
        where: {
          id: record.id,
          usedAt: null,
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });

      if (claimed.count !== 1) {
        throw new ResetTokenRaceError();
      }

      await tx.user.update({
        where: { id: record.userId },
        data: {
          passwordHash,
          passwordChangedAt: now,
          sessionVersion: { increment: 1 },
        },
      });

      await tx.passwordResetToken.deleteMany({
        where: { userId: record.userId, id: { not: record.id } },
      });

      await logAudit(record.userId, "PASSWORD_RESET_COMPLETED", "User", record.userId, meta, tx);
    });
  } catch (error) {
    if (error instanceof ResetTokenRaceError) {
      return invalidMessage;
    }
    throw error;
  }

  redirect("/login?reset=1");
}
