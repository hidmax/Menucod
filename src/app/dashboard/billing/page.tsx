import type { Metadata } from "next";

import { AccessDenied, SessionExpired } from "@/components/access-state";
import { BillingPanel } from "@/components/dashboard/billing-panel";
import { PageLinks } from "@/components/dashboard/page-links";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Select, TextInput } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { isAuthError, requireRole } from "@/lib/auth/guards";
import { billingFilters, BILLING_VENUE_STATUSES } from "@/lib/billing/filters";
import { SUBSCRIPTION_STATUS_LABELS } from "@/lib/labels";
import { pageNumber, paginationWindow, queryValue, type SearchParams } from "@/lib/pagination";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = { title: "Биллинг — DigitalMenu" };
export const instant = false;

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  try {
    await requireRole("OWNER");
  } catch (error) {
    if (isAuthError(error)) {
      return error.status === 401 ? (
        <SessionExpired />
      ) : (
        <AccessDenied message="Раздел биллинга доступен только владельцу платформы." />
      );
    }
    throw error;
  }

  const params = await searchParams;
  const filters = billingFilters(params);
  const [venueCount, invoiceCount] = await Promise.all([
    prisma.venue.count({ where: filters.venueWhere }),
    prisma.invoice.count({ where: filters.invoiceWhere }),
  ]);
  const {
    skip: venueSkip,
    take: venueTake,
    ...venuePage
  } = paginationWindow(pageNumber(queryValue(params, "venuePage")), venueCount, 25);
  const {
    skip: invoiceSkip,
    take: invoiceTake,
    ...invoicePage
  } = paginationWindow(pageNumber(queryValue(params, "invoicePage")), invoiceCount, 25);
  const [venues, invoiceRows] = await Promise.all([
    prisma.venue.findMany({
      where: filters.venueWhere,
      select: {
        id: true,
        name: true,
        slug: true,
        graceDaysOverride: true,
        organization: { select: { id: true, name: true } },
        subscription: {
          select: {
            id: true,
            status: true,
            plan: true,
            planCode: true,
            trialEndsAt: true,
            currentPeriodEnd: true,
            graceEndsAt: true,
          },
        },
      },
      orderBy: [{ organization: { name: "asc" } }, { name: "asc" }, { id: "asc" }],
      skip: venueSkip,
      take: venueTake,
    }),
    prisma.invoice.findMany({
      where: filters.invoiceWhere,
      orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
      skip: invoiceSkip,
      take: invoiceTake,
      select: {
        id: true,
        amountKopecks: true,
        plan: true,
        planCode: true,
        status: true,
        issuedAt: true,
        comment: true,
        venue: { select: { name: true, slug: true } },
      },
    }),
  ]);
  const invoices = invoiceRows.map(({ venue, ...invoice }) => ({
    ...invoice,
    venueName: venue.name,
    venueSlug: venue.slug,
  }));

  return (
    <main className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Владелец платформы"
        title="Биллинг и подписки"
        description="Ручная выставка счетов и подтверждение платежей. Оплата на сайте не принимается."
      />
      <form
        action="/dashboard/billing"
        className="grid gap-4 rounded-2xl border border-line bg-surface p-5 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-end"
      >
        <Field label="Поиск">
          <TextInput
            name="q"
            defaultValue={filters.search}
            maxLength={120}
            placeholder="Заведение, организация или slug"
          />
        </Field>
        <Field label="Статус подписки">
          <Select name="status" defaultValue={filters.status}>
            <option value="">Все статусы</option>
            {BILLING_VENUE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {SUBSCRIPTION_STATUS_LABELS[status]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Срок до">
          <TextInput type="date" name="endBefore" defaultValue={filters.endBefore} />
        </Field>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 sm:col-span-2 lg:col-span-1 lg:flex-col lg:items-start">
          <Checkbox
            name="invoices"
            value="pending"
            defaultChecked={filters.pendingOnly}
            label="Только неоплаченные счета"
            className="min-h-10"
          />
          <Button type="submit" variant="primary">
            Применить
          </Button>
        </div>
      </form>{" "}
      <BillingPanel
        venues={venues}
        invoices={invoices}
        venuePagination={
          <PageLinks
            path="/dashboard/billing"
            params={params}
            pageKey="venuePage"
            pagination={venuePage}
            label="Страницы подписок"
          />
        }
        invoicePagination={
          <PageLinks
            path="/dashboard/billing"
            params={params}
            pageKey="invoicePage"
            pagination={invoicePage}
            label="Страницы счетов"
          />
        }
      />
    </main>
  );
}
