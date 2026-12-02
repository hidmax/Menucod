import { logAudit } from "@/lib/audit";
import { authErrorResponse, requireRole } from "@/lib/auth/guards";
import { billingFilters } from "@/lib/billing/filters";
import { BILLING_PLAN_LABELS } from "@/lib/labels";
import {
  BillingRouteError,
  billingJsonError,
  billingRouteError,
  hasTrustedOrigin,
  readJsonBody,
} from "@/lib/billing/http";
import { STANDARD_TARIFFS } from "@/lib/billing/tariffs";
import { billingTransaction, lockBillingVenue } from "@/lib/billing/transaction";
import { createInvoiceSchema } from "@/lib/billing/validation";
import { rublesToKopecks } from "@/lib/menu/money";
import { pageNumber, paginationWindow } from "@/lib/pagination";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";

export async function GET(request: Request): Promise<Response> {
  try {
    await requireRole("OWNER");
    const params = Object.fromEntries(new URL(request.url).searchParams);
    const { invoiceWhere: where } = billingFilters(params);
    const count = await prisma.invoice.count({ where });
    const { skip, take, ...pagination } = paginationWindow(pageNumber(params.page), count, 25);
    const invoices = await prisma.invoice.findMany({
      where,
      orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
      skip,
      take,
      select: {
        id: true,
        venueId: true,
        subscriptionId: true,
        amountKopecks: true,
        plan: true,
        planCode: true,
        status: true,
        issuedAt: true,
        dueAt: true,
        paidAt: true,
        comment: true,
        confirmedByUserId: true,
        venue: {
          select: {
            name: true,
            slug: true,
            organization: { select: { name: true } },
          },
        },
      },
    });
    return Response.json(
      { data: invoices, pagination },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return authErrorResponse(error) ?? billingRouteError(error, "Не удалось загрузить счета.");
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!hasTrustedOrigin(request)) {
    return billingJsonError("Недоверенный источник запроса.", 403);
  }

  try {
    const user = await requireRole("OWNER");
    const body = await readJsonBody(request);
    if (!body.ok) return billingJsonError(body.error, body.status);
    const parsed = createInvoiceSchema.safeParse(body.value);
    if (!parsed.success) {
      return billingJsonError(
        "Проверьте параметры счёта.",
        400,
        parsed.error.flatten().fieldErrors as Record<string, string[]>,
      );
    }

    const tariff = STANDARD_TARIFFS.find(({ code }) => code === parsed.data.planCode);
    let amountKopecks: number;
    if (tariff) {
      if (tariff.plan !== parsed.data.plan) {
        return billingJsonError("Период не соответствует выбранному тарифу.", 400);
      }
      amountKopecks = tariff.amountKopecks;
    } else {
      try {
        amountKopecks = rublesToKopecks(parsed.data.amountRubles ?? "");
      } catch (error) {
        return billingJsonError(
          error instanceof Error ? error.message : "Укажите корректную сумму.",
          400,
        );
      }
      if (amountKopecks <= 0) {
        return billingJsonError("Сумма счёта должна быть больше нуля.", 400);
      }
    }

    const invoice = await billingTransaction(async (tx) => {
      await lockBillingVenue(tx, parsed.data.venueId);
      const venue = await tx.venue.findFirst({
        where: {
          id: parsed.data.venueId,
          deletedAt: null,
          organization: { deletedAt: null },
        },
        select: { id: true, slug: true, createdAt: true },
      });
      if (!venue) throw new BillingRouteError("Заведение не найдено.", 404);

      let subscription = await tx.subscription.findUnique({
        where: { venueId: venue.id },
        select: { id: true },
      });
      if (!subscription) {
        subscription = await tx.subscription.create({
          data: {
            venueId: venue.id,
            status: "TRIAL",
            plan: "MONTH",
            planCode: "MONTH",
            trialEndsAt: new Date(venue.createdAt.getTime() + 7 * 86_400_000),
          },
          select: { id: true },
        });
      }

      const created = await tx.invoice.create({
        data: {
          venueId: venue.id,
          subscriptionId: subscription.id,
          amountKopecks,
          plan: parsed.data.plan,
          planCode: parsed.data.planCode,
          status: "PENDING",
          comment: parsed.data.comment || null,
        },
        select: {
          id: true,
          venueId: true,
          amountKopecks: true,
          plan: true,
          planCode: true,
          status: true,
          issuedAt: true,
          dueAt: true,
        },
      });
      await logAudit(
        user.id,
        "INVOICE_CREATED",
        "Invoice",
        created.id,
        {
          venueId: venue.id,
          plan: BILLING_PLAN_LABELS[created.plan],
          planCode: created.planCode,
          amountKopecks: created.amountKopecks,
        },
        tx,
      );
      return { ...created, venueSlug: venue.slug };
    });

    revalidatePath("/dashboard/billing");
    revalidatePath("/dashboard");
    return Response.json(
      { data: invoice },
      { status: 201, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return billingRouteError(error, "Не удалось создать счёт.");
  }
}
