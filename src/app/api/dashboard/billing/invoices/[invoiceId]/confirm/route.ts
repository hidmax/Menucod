import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";

import { revalidatePublicMenu } from "@/lib/menu/access";

import { logAudit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/guards";
import {
  BillingRouteError,
  billingJsonError,
  billingRouteError,
  hasTrustedOrigin,
} from "@/lib/billing/http";
import { calculateCurrentPeriodEnd } from "@/lib/billing/lifecycle";
import { billingTransaction, lockBillingVenue } from "@/lib/billing/transaction";

type RouteContext = { params: Promise<{ invoiceId: string }> };

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  if (!hasTrustedOrigin(request)) {
    return billingJsonError("Недоверенный источник запроса.", 403);
  }

  try {
    const owner = await requireRole("OWNER");
    const { invoiceId } = await context.params;
    const result = await billingTransaction(async (tx) => {
      const target = await tx.invoice.findUnique({
        where: { id: invoiceId },
        select: { venueId: true },
      });
      if (!target) throw new BillingRouteError("Счёт не найден.", 404);
      await lockBillingVenue(tx, target.venueId);
      const now = new Date();
      const invoice = await tx.invoice.findFirst({
        where: {
          id: invoiceId,
          venue: { deletedAt: null, organization: { deletedAt: null } },
        },
        select: {
          id: true,
          venueId: true,
          amountKopecks: true,
          plan: true,
          planCode: true,
          status: true,
          venue: { select: { slug: true } },
        },
      });
      if (!invoice) throw new BillingRouteError("Счёт не найден.", 404);
      if (invoice.status !== "PENDING") {
        throw new BillingRouteError("Подтвердить можно только ожидающий оплаты счёт.", 409);
      }

      let existingSubscription = await tx.subscription.findUnique({
        where: { venueId: invoice.venueId },
        select: {
          id: true,
          status: true,
          currentPeriodEnd: true,
          trialEndsAt: true,
        },
      });
      if (!existingSubscription) {
        existingSubscription = await tx.subscription.create({
          data: {
            venueId: invoice.venueId,
            status: "SUSPENDED",
            plan: invoice.plan,
            planCode: invoice.planCode,
          },
          select: {
            id: true,
            status: true,
            currentPeriodEnd: true,
            trialEndsAt: true,
          },
        });
      }
      const renewalEnd = calculateCurrentPeriodEnd({
        now,
        status: existingSubscription.status,
        currentPeriodEnd: existingSubscription.currentPeriodEnd,
        trialEndsAt: existingSubscription.trialEndsAt,
        plan: invoice.plan,
      });

      const claimed = await tx.invoice.updateMany({
        where: { id: invoice.id, status: "PENDING" },
        data: {
          status: "PAID",
          paidAt: now,
          confirmedByUserId: owner.id,
          subscriptionId: existingSubscription.id,
        },
      });
      if (claimed.count !== 1) {
        throw new BillingRouteError("Счёт уже был обработан.", 409);
      }

      const payment = await tx.payment.create({
        data: {
          invoiceId: invoice.id,
          amountKopecks: invoice.amountKopecks,
          paidAt: now,
          markedByUserId: owner.id,
          note: `Подтверждено вручную владельцем платформы; тариф ${invoice.planCode}.`,
        },
        select: { id: true },
      });

      const subscription = await tx.subscription.update({
        where: { id: existingSubscription.id },
        data: {
          status: "ACTIVE",
          plan: invoice.plan,
          planCode: invoice.planCode,
          currentPeriodEnd: renewalEnd,
          trialEndsAt: null,
          graceEndsAt: null,
        },
        select: { id: true, status: true, currentPeriodEnd: true, planCode: true },
      });

      await logAudit(
        owner.id,
        "INVOICE_MARKED_PAID",
        "Invoice",
        invoice.id,
        { venueId: invoice.venueId, amountKopecks: invoice.amountKopecks, paymentId: payment.id },
        tx,
      );
      await logAudit(
        owner.id,
        "SUBSCRIPTION_PAYMENT_CONFIRMED",
        "Subscription",
        subscription.id,
        { venueId: invoice.venueId, planCode: invoice.planCode, currentPeriodEnd: renewalEnd },
        tx,
      );

      return {
        invoiceId: invoice.id,
        paymentId: payment.id,
        venueId: invoice.venueId,
        slug: invoice.venue.slug,
        subscription,
      };
    });
    revalidatePublicMenu(result.slug);
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/billing");
    return Response.json({ data: result });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return billingJsonError("По этому счёту уже зарегистрирована оплата.", 409);
    }
    return billingRouteError(error, "Не удалось подтвердить оплату.");
  }
}
