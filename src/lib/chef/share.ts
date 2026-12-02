import { randomBytes } from "node:crypto";

/** Секрет для ссылки: 24 байта в base64url (без спецсимволов в URL). */
export function generateToken(): string {
  return randomBytes(24).toString("base64url");
}
