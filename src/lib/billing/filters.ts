import type { Prisma, SubscriptionStatus } from "@prisma/client";

import { queryValue, type SearchParams } from "@/lib/pagination";
import { venueSearchWhere } from "@/lib/venues/access";

export const BILLING_VENUE_STATUSES = ["TRIAL", "ACTIVE", "GRACE", "SUSPENDED"] as const;

function isSubscriptionStatus(value: string | undefined): value is SubscriptionStatus {
  return BILLING_VENUE_STATUSES.some((status) => status === value);
}

function validDate(value?: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : "";
}

export function billingFilters(params: SearchParams) {
  const search = queryValue(params, "q")?.trim().slice(0, 120) ?? "";
  const rawStatus = queryValue(params, "status");
  const status = isSubscriptionStatus(rawStatus) ? rawStatus : "";
  const endBefore = validDate(queryValue(params, "endBefore"));
  const pendingOnly = queryValue(params, "invoices") === "pending";
  const due = endBefore ? { lte: new Date(`${endBefore}T23:59:59.999+03:00`) } : undefined;
  const subscription: Prisma.SubscriptionWhereInput = {
    ...(status ? { status } : {}),
    ...(due
      ? {
          OR: [
            { status: "TRIAL", trialEndsAt: due },
            { status: "GRACE", graceEndsAt: due },
            { status: { in: ["ACTIVE", "SUSPENDED"] }, currentPeriodEnd: due },
          ],
        }
      : {}),
  };
  const venueWhere: Prisma.VenueWhereInput = {
    deletedAt: null,
    organization: { deletedAt: null },
    AND: [venueSearchWhere(search)],
    ...(status || due ? { subscription: { is: subscription } } : {}),
  };
  const invoiceWhere: Prisma.InvoiceWhereInput = {
    venue: venueWhere,
    ...(pendingOnly ? { status: "PENDING" } : {}),
  };
  return { venueWhere, invoiceWhere, search, status, endBefore, pendingOnly };
}
