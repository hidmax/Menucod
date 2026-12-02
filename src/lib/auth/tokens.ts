import { createHash, randomBytes } from "node:crypto";

/** 32 случайных байта в base64url — 256 бит энтропии. */
export function generatePasswordResetToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * В базе хранится только SHA-256 хеш: утечка таблицы не даёт готовых ссылок.
 * Для 256-битного случайного токена соль не нужна.
 */
export function hashPasswordResetToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}
