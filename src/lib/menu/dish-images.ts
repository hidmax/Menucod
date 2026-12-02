import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { deleteObject } from "@/lib/s3";

export class RetiredDishImageError extends Error {}

export function replacedDishImage(previous: string | null, next: string | null | undefined) {
  // undefined is "keep"; null is an explicit removal.
  return next !== undefined && previous !== next ? previous : null;
}

async function lockImageKey(tx: Prisma.TransactionClient, key: string) {
  await tx.$queryRaw(Prisma.sql`
    SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))::text
  `);
}

export async function assertDishImageAttachable(tx: Prisma.TransactionClient, key: string) {
  await lockImageKey(tx, key);
  if (await tx.dishImageRetirement.findUnique({ where: { key }, select: { key: true } })) {
    throw new RetiredDishImageError();
  }
}

export async function retireUnreferencedDishImage(
  key: string,
  removeObject: (key: string) => Promise<void> = deleteObject,
): Promise<void> {
  try {
    // Both attachment and retirement use the same lock. Commit the tombstone
    // before touching S3, so no transaction can reattach a key during deletion.
    const retired = await prisma.$transaction(
      async (tx) => {
        await lockImageKey(tx, key);
        const reference = await tx.dish.findFirst({
          where: { imageKey: key },
          select: { id: true },
        });
        if (reference) return false; // archived dishes also retain their images
        await tx.dishImageRetirement.upsert({ where: { key }, create: { key }, update: {} });
        return true;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
    if (retired) await removeObject(key);
  } catch (error) {
    console.error("[menu] old dish image cleanup failed", { key, error });
  }
}
