import { timingSafeEqual } from "node:crypto";

export function isValidCronAuthorization(
  expectedSecret: string | undefined,
  authorizationHeader: string | null,
): boolean {
  const expected = expectedSecret?.trim();
  const match = authorizationHeader?.match(/^Bearer\s+(.+)$/i);
  if (!expected || !match) return false;

  const suppliedBytes = Buffer.from(match[1], "utf8");
  const expectedBytes = Buffer.from(expected, "utf8");
  if (suppliedBytes.length !== expectedBytes.length) return false;
  return timingSafeEqual(suppliedBytes, expectedBytes);
}
