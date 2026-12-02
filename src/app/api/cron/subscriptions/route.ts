import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";

import { logAudit } from "@/lib/audit";
import { revalidatePublicMenu } from "@/lib/menu/access";
import { isValidCronAuthorization } from "@/lib/billing/cron-auth";
import {
  getDueSubscriptionTransitions,
  type AutomaticSubscriptionTransition,
} from "@/lib/billing/lifecycle";
import { billingTransaction, lockBillingVenue } from "@/lib/billing/transaction";
import { prisma } from "@/lib/prisma";

const AUDIT_ACTIONS: Record<AutomaticSubscriptionTransition["from"], string> = {
  TRIAL: "SUBSCRIPTION_TRIAL_TO_GRACE",
  ACTIVE: "SUBSCRIPTION_ACTIVE_TO_GRACE",
  GRACE: "SUBSCRIPTION_GRACE_TO_SUSPENDED",
};
const BATCH_SIZE = 100;
const HEADERS = { "Cache-Control": "no-store" };

export async function POST(request: Request): Promise<Response> {
  if (!isValidCronAuthorization(process.env.CRON_SECRET, request.headers.get("authorization"))) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: HEADERS });
  }

  const now = new Date();
  const due: Prisma.SubscriptionWhereInput = {
    venue: { deletedAt: null, organization: { deletedAt: null } },
    OR: [
      { status: "TRIAL", trialEndsAt: { lte: now } },
      { status: "ACTIVE", currentPeriodEnd: { lte: now } },
      { status: "GRACE", graceEndsAt: { lte: now } },
    ],
  };
  const result = { movedToGrace: 0, movedToSuspended: 0, processedAt: now.toISOString() };
  let lastId: string | undefined;
  let failures = 0;

  try {
    while (true) {
      const candidates: { id: string; venueId: string }[] = await prisma.subscription.findMany({
        where: { ...due, ...(lastId ? { id: { gt: lastId } } : {}) },
        select: { id: true, venueId: true },
        orderBy: { id: "asc" },
        take: BATCH_SIZE,
      });
      if (!candidates.length) break;

      for (const candidate of candidates) {
        try {
          const applied = await billingTransaction(async (tx) => {
            await lockBillingVenue(tx, candidate.venueId);
            const current = await tx.subscription.findFirst({
              where: { id: candidate.id, ...due },
              select: {
                id: true,
                status: true,
                currentPeriodEnd: true,
                trialEndsAt: true,
                graceEndsAt: true,
                venue: { select: { slug: true, graceDaysOverride: true } },
              },
            });
            if (!current) return null;
            const steps = getDueSubscriptionTransitions(
              { ...current, graceDaysOverride: current.venue.graceDaysOverride },
              now,
            );
            const last = steps.at(-1);
            if (!last) return null;
            await tx.subscription.update({
              where: { id: current.id },
              data: { status: last.to, graceEndsAt: last.graceEndsAt },
            });
            for (const step of steps) {
              await logAudit(
                null,
                AUDIT_ACTIONS[step.from],
                "Subscription",
                current.id,
                {
                  venueId: candidate.venueId,
                  previousStatus: step.from,
                  nextStatus: step.to,
                  graceEndsAt: step.graceEndsAt,
                },
                tx,
              );
            }
            return { steps, slug: current.venue.slug };
          });
          if (!applied) continue;
          for (const step of applied.steps) {
            if (step.to === "GRACE") result.movedToGrace++;
            else result.movedToSuspended++;
          }
          revalidatePublicMenu(applied.slug);
        } catch (error) {
          failures++;
          console.error("[billing:cron] subscription processing failed", {
            subscriptionId: candidate.id,
            error,
          });
        }
      }
      if (candidates.length < BATCH_SIZE) break;
      lastId = candidates.at(-1)!.id;
    }
    if (result.movedToGrace || result.movedToSuspended) {
      revalidatePath("/dashboard");
      revalidatePath("/dashboard/billing");
    }
  } catch (error) {
    failures++;
    console.error("[billing:cron] run failed", error);
  }

  if (failures) {
    console.error("[billing:cron] incomplete", { ...result, failures });
    return Response.json(
      { ...result, error: "Subscription processing incomplete" },
      {
        status: 500,
        headers: HEADERS,
      },
    );
  }
  console.info("[billing:cron] succeeded", result);
  return Response.json(result, { headers: HEADERS });
}
