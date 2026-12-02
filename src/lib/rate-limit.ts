import { createHmac } from "node:crypto";

import { Prisma } from "@prisma/client";

import { assertSecureAuthSecret } from "@/lib/auth/security";
import { prisma } from "@/lib/prisma";

const FALLBACK_DEV_SECRET = "digitalmenu-local-development-rate-limit-key";
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;

const globalForRateLimitCleanup = globalThis as unknown as {
  __digitalmenuRateLimitCleanupAt?: number;
};

function hashKey(key: string): string {
  assertSecureAuthSecret();
  const secret = process.env.AUTH_SECRET ?? FALLBACK_DEV_SECRET;
  return createHmac("sha256", secret).update(key).digest("hex");
}

async function cleanupExpiredBuckets(now: Date): Promise<void> {
  const lastCleanup = globalForRateLimitCleanup.__digitalmenuRateLimitCleanupAt ?? 0;
  if (now.getTime() - lastCleanup < CLEANUP_INTERVAL_MS) return;

  globalForRateLimitCleanup.__digitalmenuRateLimitCleanupAt = now.getTime();
  try {
    await prisma.rateLimitBucket.deleteMany({ where: { resetAt: { lte: now } } });
  } catch (error) {
    // Cleanup is best effort; a failed cleanup must not disable throttling.
    console.error("[rate-limit] expired bucket cleanup failed", error);
  }
}

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

/**
 * PostgreSQL-backed fixed-window counter. Updates are atomic across workers and
 * application instances; only an HMAC of the account/IP key is stored.
 */
export async function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult> {
  if (!Number.isInteger(limit) || limit < 1 || !Number.isFinite(windowMs) || windowMs < 1) {
    throw new Error("Invalid rate-limit configuration.");
  }

  const now = new Date();
  const nextResetAt = new Date(now.getTime() + windowMs);
  const keyHash = hashKey(key);

  const rows = await prisma.$queryRaw<Array<{ count: number; resetAt: Date }>>(Prisma.sql`
    INSERT INTO "rate_limit_buckets" ("key", "count", "resetAt")
    VALUES (${keyHash}, 1, ${nextResetAt})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE
        WHEN "rate_limit_buckets"."resetAt" <= ${now} THEN 1
        ELSE LEAST("rate_limit_buckets"."count" + 1, ${limit + 1})
      END,
      "resetAt" = CASE
        WHEN "rate_limit_buckets"."resetAt" <= ${now} THEN ${nextResetAt}
        ELSE "rate_limit_buckets"."resetAt"
      END
    RETURNING "count", "resetAt"
  `);

  await cleanupExpiredBuckets(now);
  const bucket = rows[0];
  if (!bucket) throw new Error("Rate-limit bucket was not returned by the database.");

  return {
    allowed: bucket.count <= limit,
    remaining: Math.max(0, limit - bucket.count),
    retryAfterSeconds: Math.max(0, Math.ceil((bucket.resetAt.getTime() - now.getTime()) / 1000)),
  };
}
