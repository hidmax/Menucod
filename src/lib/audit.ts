import type { Prisma, PrismaClient } from "@prisma/client";

import { prisma } from "./prisma";

type AuditDatabase = PrismaClient | Prisma.TransactionClient;

function toJsonValue(payload: Record<string, unknown> | null | undefined): Prisma.InputJsonValue {
  if (!payload) return {};
  return JSON.parse(JSON.stringify(payload)) as Prisma.InputJsonValue;
}

/**
 * Запись критичного действия в audit_log.
 *
 * `actorUserId = null` используется для системных событий и неудачных входов,
 * когда пользователь ещё не аутентифицирован.
 *
 * Для атомарности передайте транзакционный клиент пятым аргументом:
 * `await prisma.$transaction(async (tx) => { ...; await logAudit(..., tx); })`.
 */
export async function logAudit(
  actorUserId: string | null,
  action: string,
  entityType: string,
  entityId: string,
  payload?: Record<string, unknown> | null,
  database: AuditDatabase = prisma,
): Promise<void> {
  await database.auditLog.create({
    data: {
      actorUserId,
      action,
      entityType,
      entityId,
      payloadJson: payload ? toJsonValue(payload) : undefined,
    },
  });
}

/**
 * Аудит не должен ломать основной сценарий (например, вход пользователя),
 * если запись в журнал временно недоступна. Ошибка логируется.
 */
export async function logAuditSafe(
  actorUserId: string | null,
  action: string,
  entityType: string,
  entityId: string,
  payload?: Record<string, unknown> | null,
  database?: AuditDatabase,
): Promise<void> {
  try {
    await logAudit(actorUserId, action, entityType, entityId, payload, database);
  } catch (error) {
    console.error("[audit] failed to write audit log", { action, entityType, entityId, error });
  }
}
