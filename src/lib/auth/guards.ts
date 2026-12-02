import type { GlobalRole, VenueAccessRole } from "@prisma/client";
import { connection } from "next/server";
import { cache } from "react";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  globalRole: GlobalRole;
  sessionVersion: number;
  consentAcceptedAt: Date | null;
  consentVersion: string | null;
  referralCode: string | null;
  lastLoginAt: Date | null;
  createdAt: Date;
};

export type AuthErrorCode = "UNAUTHENTICATED" | "FORBIDDEN" | "VENUE_NOT_FOUND";

export class AuthError extends Error {
  readonly code: AuthErrorCode;
  readonly status: 401 | 403 | 404;

  constructor(code: AuthErrorCode, message: string, status: 401 | 403 | 404) {
    super(message);
    this.name = "AuthError";
    this.code = code;
    this.status = status;
  }
}

export function isAuthError(error: unknown): error is AuthError {
  return error instanceof AuthError;
}

/** Готовый JSON-ответ для API Route. Возвращает null, если ошибка не авторизационная. */
export function authErrorResponse(error: unknown): Response | null {
  if (!isAuthError(error)) return null;

  return Response.json({ error: error.message, code: error.code }, { status: error.status });
}

/**
 * Текущий пользователь из JWT + свежая проверка по БД.
 *
 * Проверяем deletedAt и sessionVersion: после сброса пароля старые токены
 * перестают действовать, даже если cookie ещё не истекла.
 */
export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  // Layouts and pages may be rendered in parallel during prefetch. Auth.js
  // uses crypto while decoding/reissuing a session, so gate the read here.
  await connection();
  const session = await auth();
  const sessionUser = session?.user;

  if (!sessionUser?.id) return null;

  const user = await prisma.user.findFirst({
    where: { id: sessionUser.id, deletedAt: null },
    select: {
      id: true,
      email: true,
      name: true,
      globalRole: true,
      sessionVersion: true,
      consentAcceptedAt: true,
      consentVersion: true,
      referralCode: true,
      lastLoginAt: true,
      createdAt: true,
    },
  });

  if (!user) return null;
  if (sessionUser.sessionVersion !== user.sessionVersion) return null;

  return user;
});

export async function requireAuth(): Promise<AuthUser> {
  const user = await getCurrentUser();

  if (!user) {
    throw new AuthError("UNAUTHENTICATED", "Требуется вход в аккаунт.", 401);
  }

  return user;
}

/**
 * Проверка глобальной роли. OWNER проходит всегда (владелец платформы).
 * Без аргументов достаточно любой аутентифицированной роли.
 */
export async function requireRole(...roles: GlobalRole[]): Promise<AuthUser> {
  const user = await requireAuth();

  if (user.globalRole === "OWNER") return user;
  if (roles.length === 0 || roles.includes(user.globalRole)) return user;

  throw new AuthError("FORBIDDEN", "Недостаточно прав для этого действия.", 403);
}

export type VenueSummary = {
  id: string;
  name: string;
  slug: string;
  organizationId: string;
};

export type VenueAccessGrant = {
  user: AuthUser;
  venue: VenueSummary;
  /** null — доступ платформенного сотрудника без строки venue_access. */
  role: VenueAccessRole | null;
  source: "owner" | "staff" | "organization_owner" | "venue_access";
};

export type RequireVenueAccessOptions = {
  /** Если переданы, доступ разрешён только этим ролям внутри заведения. */
  roles?: VenueAccessRole[];
  /** Уже полученный пользователь — чтобы не делать повторный запрос в API Route. */
  user?: AuthUser;
};

/**
 * Главный гард для всего, что принимает venueId.
 *
 * - OWNER — доступ ко всем заведениям;
 * - STAFF_MANAGER — доступ ко всем заведениям, если не задан явный список ролей;
 * - владелец организации — CLIENT_OWNER даже без строки venue_access;
 * - остальные — только через venue_access.
 *
 * Чужой или несуществующий venueId неотличимы: 404 / VENUE_NOT_FOUND.
 */
export async function requireVenueAccess(
  venueId: string,
  options: RequireVenueAccessOptions = {},
): Promise<VenueAccessGrant> {
  const user = options.user ?? (await requireAuth());

  if (!venueId || venueId.length > 64) {
    throw new AuthError("VENUE_NOT_FOUND", "Заведение не найдено.", 404);
  }

  const venue = await prisma.venue.findFirst({
    where: { id: venueId, deletedAt: null },
    select: {
      id: true,
      name: true,
      slug: true,
      organizationId: true,
      organization: { select: { ownerUserId: true, deletedAt: true } },
    },
  });

  if (!venue || venue.organization.deletedAt) {
    throw new AuthError("VENUE_NOT_FOUND", "Заведение не найдено.", 404);
  }

  const summary: VenueSummary = {
    id: venue.id,
    name: venue.name,
    slug: venue.slug,
    organizationId: venue.organizationId,
  };

  if (user.globalRole === "OWNER") {
    return { user, venue: summary, role: null, source: "owner" };
  }

  // Платформенный менеджер видит все заведения для поддержки и редактирования меню.
  // Для действий с ограничением по роли внутри заведения ему всё равно нужна строка venue_access.
  if (user.globalRole === "STAFF_MANAGER" && !options.roles?.length) {
    return { user, venue: summary, role: null, source: "staff" };
  }

  let role: VenueAccessRole | null = null;
  let source: VenueAccessGrant["source"] = "venue_access";

  if (venue.organization.ownerUserId === user.id) {
    role = "CLIENT_OWNER";
    source = "organization_owner";
  } else {
    const access = await prisma.venueAccess.findUnique({
      where: { venueId_userId: { venueId: venue.id, userId: user.id } },
      select: { role: true },
    });

    if (access) {
      role = access.role;
    }
  }

  if (!role) {
    throw new AuthError("FORBIDDEN", "Нет доступа к этому заведению.", 403);
  }

  if (options.roles?.length && !options.roles.includes(role)) {
    throw new AuthError("FORBIDDEN", "Недостаточно прав для этого действия в заведении.", 403);
  }

  return { user, venue: summary, role, source };
}
