import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";

/** All subscription writers lock the same parent row, including when no subscription exists yet. */
export async function lockBillingVenue(tx: Prisma.TransactionClient, venueId: string) {
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "venues" WHERE "id" = ${venueId} FOR UPDATE`);
}

export async function billingTransaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>) {
  for (let attempt = 1; ; attempt++) {
    try {
      // Reads after acquiring the lock must see the previous writer's commit.
      return await prisma.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      });
    } catch (error) {
      if (
        attempt >= 3 ||
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== "P2034"
      ) {
        throw error;
      }
    }
  }
}
