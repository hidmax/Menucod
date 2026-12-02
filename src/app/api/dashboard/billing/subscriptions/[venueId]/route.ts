import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";

import { revalidatePublicMenu } from "@/lib/menu/access";

import { logAudit } from "@/lib/audit";
import { authErrorResponse, requireRole } from "@/lib/auth/guards";
import {
  BillingRouteError,
  billingJsonError,
  billingRouteError,
  hasTrustedOrigin,
  readJsonBody,
} from "@/lib/billing/http";
import { subscriptionAdminActionSchema } from "@/lib/billing/validation";
import { DEFAULT_GRACE_DAYS } from "@/lib/billing/lifecycle";
import { billingTransaction, lockBillingVenue } from "@/lib/billing/transaction";

type RouteContext = { params: Promise<{ venueId: string }> };

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

export async function PATCH(request: Request, context: RouteContext): Promise<Response> {
  if (!hasTrustedOrigin(request)) {
    return billingJsonError("Недоверенный источник запроса.", 403);
  }

  try {
    const owner = await requireRole("OWNER");
    const { venueId } = await context.params;
    const body = await readJsonBody(request);
    if (!body.ok) return billingJsonError(body.error, body.status);
    const parsed = subscriptionAdminActionSchema.safeParse(body.value);
    if (!parsed.success) {
      return billingJsonError(
        "Проверьте параметры ручного изменения подписки.",
        400,
        parsed.error.flatten().fieldErrors as Record<string, string[]>,
      );
    }

    const result = await billingTransaction(async (tx) => {
      await lockBillingVenue(tx, venueId);
      const now = new Date();
      const venue = await tx.venue.findFirst({
        where: { id: venueId, deletedAt: null, organization: { deletedAt: null } },
        select: { id: true, slug: true, graceDaysOverride: true },
      });
      if (!venue) throw new BillingRouteError("Заведение не найдено.", 404);

      if (parsed.data.action === "setGraceDays") {
        const previousDays = venue.graceDaysOverride ?? DEFAULT_GRACE_DAYS;
        const nextDays = parsed.data.days ?? DEFAULT_GRACE_DAYS;
        await tx.venue.update({
          where: { id: venue.id },
          data: { graceDaysOverride: parsed.data.days },
        });
        let current = await tx.subscription.findUnique({
          where: { venueId },
          select: {
            id: true,
            status: true,
            plan: true,
            planCode: true,
            trialEndsAt: true,
            currentPeriodEnd: true,
            graceEndsAt: true,
          },
        });
        // Уже идущий льготный период пересчитываем от его фактического начала.
        if (current?.status === "GRACE" && current.graceEndsAt) {
          const graceStart = current.graceEndsAt.getTime() - previousDays * 86_400_000;
          current = await tx.subscription.update({
            where: { id: current.id },
            data: { graceEndsAt: new Date(graceStart + nextDays * 86_400_000) },
            select: {
              id: true,
              status: true,
              plan: true,
              planCode: true,
              trialEndsAt: true,
              currentPeriodEnd: true,
              graceEndsAt: true,
            },
          });
        }
        await logAudit(
          owner.id,
          "SUBSCRIPTION_GRACE_DAYS_CHANGED",
          "Venue",
          venue.id,
          {
            previousOverride: venue.graceDaysOverride,
            nextOverride: parsed.data.days,
            effectiveDays: nextDays,
            graceEndsAt: current?.graceEndsAt?.toISOString() ?? null,
          },
          tx,
        );
        return { venue: { id: venue.id, slug: venue.slug }, subscription: current };
      }

      let subscription = await tx.subscription.findUnique({
        where: { venueId },
        select: {
          id: true,
          status: true,
          plan: true,
          planCode: true,
          trialEndsAt: true,
          currentPeriodEnd: true,
          graceEndsAt: true,
        },
      });
      const previousStatus = subscription?.status ?? "NONE";
      if (!subscription) {
        subscription = await tx.subscription.create({
          data: {
            venueId,
            status: "TRIAL",
            plan: "MONTH",
            planCode: "MONTH",
            trialEndsAt: addDays(now, 7),
          },
          select: {
            id: true,
            status: true,
            plan: true,
            planCode: true,
            trialEndsAt: true,
            currentPeriodEnd: true,
            graceEndsAt: true,
          },
        });
      }

      let data: Prisma.SubscriptionUpdateInput;
      if (parsed.data.action === "extendTrial") {
        const trialAnchor =
          subscription.status === "TRIAL" &&
          subscription.trialEndsAt &&
          subscription.trialEndsAt > now
            ? subscription.trialEndsAt
            : now;
        data = {
          status: "TRIAL",
          trialEndsAt: addDays(trialAnchor, parsed.data.days),
          graceEndsAt: null,
        };
      } else if (
        parsed.data.action === "extendAccess" ||
        (parsed.data.action === "forceStatus" && parsed.data.status === "ACTIVE")
      ) {
        const days =
          parsed.data.action === "extendAccess" ? parsed.data.days : (parsed.data.days ?? 30);
        const anchorCandidates = [
          subscription.currentPeriodEnd,
          subscription.status === "TRIAL" ? subscription.trialEndsAt : null,
        ].filter((value): value is Date => value !== null && value.getTime() > now.getTime());
        const anchor = anchorCandidates.reduce(
          (latest, date) => (date > latest ? date : latest),
          now,
        );
        data = {
          status: "ACTIVE",
          currentPeriodEnd: addDays(anchor, days),
          trialEndsAt: null,
          graceEndsAt: null,
        };
      } else {
        data = { status: "SUSPENDED", graceEndsAt: null };
      }

      const updated = await tx.subscription.update({
        where: { id: subscription.id },
        data,
        select: {
          id: true,
          status: true,
          plan: true,
          planCode: true,
          trialEndsAt: true,
          currentPeriodEnd: true,
          graceEndsAt: true,
        },
      });
      await logAudit(
        owner.id,
        "SUBSCRIPTION_MANUALLY_ADJUSTED",
        "Subscription",
        updated.id,
        {
          venueId,
          action: parsed.data.action,
          previousStatus,
          nextStatus: updated.status,
          days: "days" in parsed.data ? parsed.data.days : undefined,
        },
        tx,
      );
      return { venue, subscription: updated };
    });

    revalidatePublicMenu(result.venue.slug);
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/billing");
    return Response.json({ data: result }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      console.error("[billing] manual subscription action failed", error);
    }
    return authErrorResponse(error) ?? billingRouteError(error, "Не удалось изменить подписку.");
  }
}
