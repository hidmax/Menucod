import { ArrowRight, OctagonAlert, TriangleAlert } from "lucide-react";
import Link from "next/link";
import type { BillingPlan, InvoiceStatus, SubscriptionStatus } from "@prisma/client";

import { SubscriptionBadge } from "@/components/ui/badge";
import { INVOICE_STATUS_LABELS } from "@/lib/labels";
import { getPlanCodeLabel } from "@/lib/billing/tariffs";
import { formatKopecks } from "@/lib/menu/public-format";

type SummaryInvoice = {
  id: string;
  amountKopecks: number;
  planCode: string;
  status: InvoiceStatus;
  issuedAt: Date;
};

type VenueSubscription = {
  status: SubscriptionStatus;
  plan: BillingPlan;
  planCode: string;
  trialEndsAt: Date | null;
  currentPeriodEnd: Date | null;
  graceEndsAt: Date | null;
} | null;

const endDateFormatter = new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "long",
  timeZone: "Europe/Moscow",
});

const invoiceDateFormatter = new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "short",
  timeZone: "Europe/Moscow",
});

/** Тариф и срок окончания текущего этапа подписки (по Москве). */
export function subscriptionTerm(subscription: NonNullable<VenueSubscription>) {
  const endDate =
    subscription.status === "TRIAL"
      ? subscription.trialEndsAt
      : subscription.status === "GRACE"
        ? subscription.graceEndsAt
        : subscription.currentPeriodEnd;
  return {
    planLabel: getPlanCodeLabel(subscription.planCode || subscription.plan),
    endLabel: endDate ? endDateFormatter.format(endDate) : "не указана",
  };
}

export function VenueBillingSummary({
  slug,
  subscription,
  invoices,
  globalRole,
  billingContactEmail,
  showStatus = true,
}: {
  slug: string;
  subscription: VenueSubscription;
  invoices: SummaryInvoice[] | null;
  globalRole: string;
  billingContactEmail: string | null;
  /** Плашку статуса и срок можно скрыть, если страница показывает их отдельно. */
  showStatus?: boolean;
}) {
  if (!subscription) {
    return <p className="text-xs text-muted">Подписка пока не настроена.</p>;
  }

  const { planLabel, endLabel } = subscriptionTerm(subscription);
  const billingMailto = billingContactEmail
    ? `mailto:${encodeURIComponent(billingContactEmail)}?subject=${encodeURIComponent(`Продление подписки — ${slug}`)}`
    : null;

  return (
    <div className="flex min-w-0 flex-col gap-2 text-xs">
      {showStatus ? (
        <p className="flex flex-wrap items-center gap-2">
          <SubscriptionBadge status={subscription.status} />
          <span className="text-muted">
            {planLabel} · до {endLabel}
          </span>
        </p>
      ) : null}
      {subscription.status === "GRACE" ? (
        <p className="flex items-start gap-1.5 font-medium text-warn">
          <TriangleAlert aria-hidden="true" className="mt-px size-4 shrink-0" strokeWidth={1.8} />
          Меню доступно гостям; редактирование временно заблокировано.
        </p>
      ) : null}
      {subscription.status === "SUSPENDED" ? (
        <p className="flex items-start gap-1.5 font-medium text-danger">
          <OctagonAlert aria-hidden="true" className="mt-px size-4 shrink-0" strokeWidth={1.8} />
          Публичное меню временно недоступно.
        </p>
      ) : null}

      {invoices?.length ? (
        <ul className="flex flex-col gap-1">
          {invoices.map((invoice) => (
            <li key={invoice.id} className="flex flex-wrap gap-x-2 text-muted">
              <span>{invoiceDateFormatter.format(invoice.issuedAt)}</span>
              <span>{getPlanCodeLabel(invoice.planCode)}</span>
              <span>{formatKopecks(invoice.amountKopecks)}</span>
              <span>{INVOICE_STATUS_LABELS[invoice.status]}</span>
            </li>
          ))}
        </ul>
      ) : invoices ? (
        <p className="text-muted">Счетов пока нет.</p>
      ) : null}

      {globalRole === "OWNER" ? (
        <Link
          href="/dashboard/billing"
          className="inline-flex min-h-8 items-center gap-1 font-semibold text-primary hover:underline"
        >
          Управление биллингом
          <ArrowRight aria-hidden="true" className="size-3.5" />
        </Link>
      ) : (
        <details>
          <summary className="inline-flex min-h-8 cursor-pointer items-center font-semibold text-primary hover:underline">
            Продлить подписку
          </summary>
          <p className="mt-1 leading-5 text-muted">
            Для выставления счёта сообщите владельцу платформы адрес меню заведения:{" "}
            <code>{slug}</code>.
          </p>
          {billingMailto ? (
            <a
              className="mt-1 inline-flex min-h-8 items-center font-semibold text-primary hover:underline"
              href={billingMailto}
            >
              Написать для продления
            </a>
          ) : null}
        </details>
      )}
    </div>
  );
}
