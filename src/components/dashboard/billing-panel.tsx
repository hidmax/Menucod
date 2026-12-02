"use client";

import type { BillingPlan, InvoiceStatus, SubscriptionStatus } from "@prisma/client";
import { ChevronDown, CircleCheck, ReceiptText } from "lucide-react";
import { useRouter } from "next/navigation";
import { Fragment, useState, type FormEvent, type ReactNode } from "react";

import { Badge, SubscriptionBadge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Select, TextInput, Textarea } from "@/components/ui/field";
import { ConfirmDialog } from "@/components/ui/modal";
import { cx } from "@/lib/cx";
import { DEFAULT_GRACE_DAYS } from "@/lib/billing/lifecycle";
import { getPlanCodeLabel, STANDARD_TARIFFS } from "@/lib/billing/tariffs";
import { BILLING_PLAN_LABELS, INVOICE_STATUS_LABELS } from "@/lib/labels";
import { formatKopecks } from "@/lib/menu/public-format";

type InvoiceRow = {
  id: string;
  amountKopecks: number;
  plan: BillingPlan;
  planCode: string;
  status: InvoiceStatus;
  issuedAt: Date;
  comment: string | null;
  venueName: string;
  venueSlug: string;
};

type VenueRow = {
  id: string;
  name: string;
  slug: string;
  graceDaysOverride: number | null;
  organization: { id: string; name: string };
  subscription: {
    id: string;
    status: SubscriptionStatus;
    plan: BillingPlan;
    planCode: string;
    trialEndsAt: Date | null;
    currentPeriodEnd: Date | null;
    graceEndsAt: Date | null;
  } | null;
};

type ManualAction = "extendTrial" | "extendAccess" | "activate" | "suspend";

type ConfirmState = { kind: "suspend"; venue: VenueRow } | { kind: "pay"; invoice: InvoiceRow };

const INVOICE_TONES: Record<InvoiceStatus, BadgeTone> = {
  PENDING: "warn",
  PAID: "ok",
  CANCELLED: "neutral",
  REFUNDED: "danger",
};

function dateTime(value: Date | null): string {
  return value
    ? new Intl.DateTimeFormat("ru-RU", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Europe/Moscow",
      }).format(new Date(value))
    : "—";
}

function dateOnly(value: Date | null): string {
  return value
    ? new Intl.DateTimeFormat("ru-RU", {
        dateStyle: "medium",
        timeZone: "Europe/Moscow",
      }).format(new Date(value))
    : "—";
}

function subscriptionEnd(venue: VenueRow): Date | null {
  if (!venue.subscription) return null;
  if (venue.subscription.status === "TRIAL") return venue.subscription.trialEndsAt;
  if (venue.subscription.status === "GRACE") return venue.subscription.graceEndsAt;
  return venue.subscription.currentPeriodEnd;
}

function graceLabel(venue: VenueRow): string {
  return venue.graceDaysOverride !== null
    ? `${venue.graceDaysOverride} дн.`
    : `${DEFAULT_GRACE_DAYS} дн. (стандарт)`;
}

function venueTone(venue: VenueRow): "warn" | "danger" | null {
  if (venue.subscription?.status === "GRACE") return "warn";
  if (venue.subscription?.status === "SUSPENDED") return "danger";
  return null;
}

const GRACE_TIP =
  "Сколько дней меню остаётся доступным гостям после окончания оплаты; редактирование меню в это время заблокировано.";

export function BillingPanel({
  venues,
  invoices,
  venuePagination,
  invoicePagination,
}: {
  venues: VenueRow[];
  invoices: InvoiceRow[];
  venuePagination: ReactNode;
  invoicePagination: ReactNode;
}) {
  const router = useRouter();
  const [requestedVenueId, setSelectedVenueId] = useState("");
  const [planCode, setPlanCode] = useState("MONTH");
  const [customPlan, setCustomPlan] = useState<BillingPlan>("MONTH");
  const [customPlanCode, setCustomPlanCode] = useState("CUSTOM");
  const [amountRubles, setAmountRubles] = useState("");
  const [comment, setComment] = useState("");
  const [daysByVenue, setDaysByVenue] = useState<Record<string, string>>({});
  const [graceByVenue, setGraceByVenue] = useState<Record<string, string>>({});
  const [actionsByVenue, setActionsByVenue] = useState<Record<string, ManualAction>>({});
  const [openVenueId, setOpenVenueId] = useState("");
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const selectedVenueId = venues.some(({ id }) => id === requestedVenueId)
    ? requestedVenueId
    : (venues[0]?.id ?? "");
  const selectedTariff = STANDARD_TARIFFS.find((tariff) => tariff.code === planCode);
  const effectivePlan = selectedTariff?.plan ?? customPlan;
  const effectivePlanCode = selectedTariff
    ? selectedTariff.code
    : customPlanCode.trim().toUpperCase();

  async function createInvoice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setPending("create");
    try {
      const response = await fetch("/api/dashboard/billing/invoices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          venueId: selectedVenueId,
          plan: effectivePlan,
          planCode: effectivePlanCode,
          ...(selectedTariff ? {} : { amountRubles }),
          comment,
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Не удалось выставить счёт.");
      setNotice(`Счёт ${formatKopecks(result.data.amountKopecks)} выставлен.`);
      setComment("");
      setAmountRubles("");
      router.refresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Не удалось выставить счёт.");
    } finally {
      setPending("");
    }
  }

  async function confirmInvoice(invoiceId: string) {
    setConfirm(null);
    setPending(invoiceId);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/dashboard/billing/invoices/${encodeURIComponent(invoiceId)}/confirm`,
        { method: "POST" },
      );
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Не удалось подтвердить оплату.");
      setNotice("Оплата подтверждена, доступ к меню активирован.");
      router.refresh();
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : "Не удалось подтвердить оплату.",
      );
    } finally {
      setPending("");
    }
  }

  async function patchSubscription(
    venue: VenueRow,
    payload: Record<string, unknown>,
    pendingKey: string,
    success: string,
  ) {
    setPending(pendingKey);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/dashboard/billing/subscriptions/${encodeURIComponent(venue.id)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Не удалось изменить подписку.");
      setNotice(success);
      router.refresh();
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : "Не удалось изменить подписку.",
      );
    } finally {
      setPending("");
    }
  }

  function applyManualAction(venue: VenueRow, confirmed = false) {
    const action = actionsByVenue[venue.id] ?? "extendAccess";
    if (action === "suspend" && !confirmed) {
      setConfirm({ kind: "suspend", venue });
      return;
    }
    setConfirm(null);
    const days = Number(daysByVenue[venue.id] ?? "30");
    const payload =
      action === "suspend"
        ? { action: "forceStatus", status: "SUSPENDED" }
        : action === "activate"
          ? { action: "forceStatus", status: "ACTIVE", days }
          : { action, days };
    void patchSubscription(venue, payload, venue.id, `Подписка «${venue.name}» обновлена.`);
  }

  function saveGraceDays(venue: VenueRow, days: number | null) {
    if (days !== null && (!Number.isInteger(days) || days < 0 || days > 90)) {
      setNotice("");
      setError("Льготный период — целое число дней от 0 до 90.");
      return;
    }
    if (days === null) {
      setGraceByVenue((current) => ({ ...current, [venue.id]: String(DEFAULT_GRACE_DAYS) }));
    }
    void patchSubscription(
      venue,
      { action: "setGraceDays", days },
      `grace-${venue.id}`,
      days === null
        ? `Льготный период «${venue.name}» сброшен до стандартных ${DEFAULT_GRACE_DAYS} дн.`
        : `Льготный период «${venue.name}»: ${days} дн.`,
    );
  }

  function manualPanel(venue: VenueRow) {
    const action = actionsByVenue[venue.id] ?? "extendAccess";
    const graceValue =
      graceByVenue[venue.id] ?? String(venue.graceDaysOverride ?? DEFAULT_GRACE_DAYS);
    const graceEndsAt = venue.subscription?.graceEndsAt ?? null;
    const busy = pending !== "";
    return (
      <div className="grid gap-5 rounded-xl border border-line bg-surface-2/50 p-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-3">
          <h4 className="text-sm font-semibold text-fg">Ручное управление подпиской</h4>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Действие" className="min-w-40 flex-1">
              <Select
                value={action}
                onChange={(event) =>
                  setActionsByVenue((current) => ({
                    ...current,
                    [venue.id]: event.target.value as ManualAction,
                  }))
                }
              >
                <option value="extendTrial">Продлить пробный период</option>
                <option value="extendAccess">Продлить доступ</option>
                <option value="activate">Активировать</option>
                <option value="suspend">Приостановить</option>
              </Select>
            </Field>
            {action !== "suspend" ? (
              <Field label="Дней" className="w-24">
                <TextInput
                  type="number"
                  min={1}
                  max={3650}
                  value={daysByVenue[venue.id] ?? "30"}
                  onChange={(event) =>
                    setDaysByVenue((current) => ({ ...current, [venue.id]: event.target.value }))
                  }
                />
              </Field>
            ) : null}
            <Button
              variant={action === "suspend" ? "danger" : "primary"}
              disabled={busy}
              onClick={() => applyManualAction(venue)}
            >
              {pending === venue.id ? "Применение…" : "Применить"}
            </Button>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <h4 className="text-sm font-semibold text-fg">Льготный период</h4>
          <p className="text-sm text-muted">
            Сейчас: <strong className="text-fg">{graceLabel(venue)}</strong>
            {graceEndsAt && venue.subscription?.status === "GRACE" ? (
              <>
                {" · "}
                <span className="text-warn">действует до {dateTime(graceEndsAt)}</span>
              </>
            ) : null}
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Льготный период, дн." tip={GRACE_TIP} className="w-40">
              <TextInput
                type="number"
                inputMode="numeric"
                min={0}
                max={90}
                step={1}
                value={graceValue}
                onChange={(event) =>
                  setGraceByVenue((current) => ({ ...current, [venue.id]: event.target.value }))
                }
              />
            </Field>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() =>
                saveGraceDays(venue, graceValue.trim() === "" ? NaN : Number(graceValue))
              }
            >
              {pending === `grace-${venue.id}` ? "Сохранение…" : "Сохранить"}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => saveGraceDays(venue, null)}>
              Сбросить до стандартных ({DEFAULT_GRACE_DAYS} дн.)
            </Button>
          </div>
        </div>
      </div>
    );
  }

  function venueButtons(venue: VenueRow, size: "sm" | "md") {
    const open = openVenueId === venue.id;
    return (
      <>
        <Button
          variant={open ? "primary" : "secondary"}
          size={size}
          aria-expanded={open}
          onClick={() => setOpenVenueId(open ? "" : venue.id)}
        >
          Ручное управление
          <ChevronDown
            aria-hidden="true"
            className={cx("size-4 transition-transform", open && "rotate-180")}
            strokeWidth={1.8}
          />
        </Button>
        <Button
          variant="ghost"
          size={size}
          onClick={() => {
            setSelectedVenueId(venue.id);
            document
              .getElementById("invoice-form")
              ?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
        >
          <ReceiptText aria-hidden="true" className="size-4" strokeWidth={1.8} />
          Выставить счёт
        </Button>
      </>
    );
  }

  function termText(venue: VenueRow) {
    if (!venue.subscription) return "Подписка не создана";
    return `${getPlanCodeLabel(venue.subscription.planCode)} · ${BILLING_PLAN_LABELS[venue.subscription.plan]} · до ${dateTime(subscriptionEnd(venue))}`;
  }

  function payButton(invoice: InvoiceRow, size: "sm" | "md") {
    if (invoice.status !== "PENDING") return null;
    return (
      <Button
        variant="primary"
        size={size}
        disabled={pending !== ""}
        onClick={() => setConfirm({ kind: "pay", invoice })}
      >
        <CircleCheck aria-hidden="true" className="size-4" strokeWidth={1.8} />
        {pending === invoice.id ? "Подтверждение…" : "Отметить оплаченным"}
      </Button>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {error ? <Callout tone="danger">{error}</Callout> : null}
      {notice ? <Callout tone="ok">{notice}</Callout> : null}

      <Card className="scroll-mt-24">
        <form id="invoice-form" onSubmit={createInvoice} className="grid gap-4 lg:grid-cols-2">
          <div className="lg:col-span-2">
            <h2 className="text-lg font-semibold tracking-tight text-fg">Выставить счёт</h2>
            <p className="mt-1 text-sm text-muted">
              Счёт будет создан со статусом «Ожидает оплаты». Деньги не списываются автоматически.
            </p>
          </div>
          <Field label="Заведение">
            <Select
              required
              value={selectedVenueId}
              onChange={(event) => setSelectedVenueId(event.target.value)}
            >
              {venues.map((venue) => (
                <option key={venue.id} value={venue.id}>
                  {venue.name} · {venue.slug}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Тариф">
            <Select value={planCode} onChange={(event) => setPlanCode(event.target.value)}>
              {STANDARD_TARIFFS.map((tariff) => (
                <option key={tariff.code} value={tariff.code}>
                  {tariff.label}
                </option>
              ))}
              <option value="CUSTOM">Произвольная сумма</option>
            </Select>
          </Field>
          {planCode === "CUSTOM" ? (
            <>
              <Field label="Период">
                <Select
                  value={customPlan}
                  onChange={(event) => setCustomPlan(event.target.value as BillingPlan)}
                >
                  <option value="MONTH">{BILLING_PLAN_LABELS.MONTH}</option>
                  <option value="QUARTER">{BILLING_PLAN_LABELS.QUARTER}</option>
                  <option value="YEAR">{BILLING_PLAN_LABELS.YEAR}</option>
                </Select>
              </Field>
              <Field
                label="Код тарифа"
                tip="Служебный код тарифа: латинские заглавные буквы, цифры и подчёркивание."
              >
                <TextInput
                  value={customPlanCode}
                  onChange={(event) => setCustomPlanCode(event.target.value.toUpperCase())}
                  required
                  minLength={2}
                  maxLength={32}
                  pattern="[A-Z][A-Z0-9_]*"
                  title="Латинские заглавные буквы, цифры и подчёркивание"
                />
              </Field>
              <Field label="Сумма, ₽">
                <TextInput
                  inputMode="decimal"
                  value={amountRubles}
                  onChange={(event) => setAmountRubles(event.target.value)}
                  required
                  placeholder="Например, 12000"
                />
              </Field>
            </>
          ) : (
            <p className="flex items-center rounded-xl border border-line bg-surface-2 px-4 text-sm text-muted sm:self-end sm:py-2.5">
              Сумма счёта:{" "}
              <strong className="ml-2 text-fg">
                {formatKopecks(selectedTariff?.amountKopecks ?? 0)}
              </strong>
            </p>
          )}
          <Field label="Комментарий к счёту" className="lg:col-span-2">
            <Textarea
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              rows={2}
              maxLength={2000}
              placeholder="Необязательно"
            />
          </Field>
          <div className="lg:col-span-2">
            <Button
              type="submit"
              variant="primary"
              disabled={pending !== "" || venues.length === 0}
            >
              {pending === "create" ? "Создание…" : "Создать счёт"}
            </Button>
          </div>
        </form>
      </Card>

      <Card>
        <CardHeader
          title="Заведения и подписки"
          description="Статусы, сроки и ручные действия владельца платформы. Льготные заведения подсвечены оранжевым, приостановленные — красным."
        />

        {venues.length ? (
          <>
            <div className="hidden xl:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-line text-xs tracking-wide text-faint uppercase">
                  <tr>
                    <th className="px-3 py-3 font-medium">Заведение</th>
                    <th className="px-3 py-3 font-medium">Статус</th>
                    <th className="px-3 py-3 font-medium">Тариф и срок</th>
                    <th className="px-3 py-3 font-medium">Льготный период</th>
                    <th className="px-3 py-3 font-medium">Действия</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {venues.map((venue) => {
                    const tone = venueTone(venue);
                    const open = openVenueId === venue.id;
                    return (
                      <Fragment key={venue.id}>
                        <tr
                          className={cx(
                            "align-top",
                            tone === "warn" && "bg-warn-soft/40",
                            tone === "danger" && "bg-danger-soft/40",
                          )}
                        >
                          <td
                            className={cx(
                              "min-w-0 border-l-[3px] border-l-transparent px-3 py-3",
                              tone === "warn" && "border-l-warn",
                              tone === "danger" && "border-l-danger",
                            )}
                          >
                            <p className="font-medium [overflow-wrap:anywhere] text-fg">
                              {venue.name}
                            </p>
                            <p className="mt-0.5 text-xs [overflow-wrap:anywhere] text-muted">
                              {venue.organization.name} · <code>/r/{venue.slug}</code>
                            </p>
                          </td>
                          <td className="px-3 py-3">
                            <SubscriptionBadge status={venue.subscription?.status} />
                          </td>
                          <td className="px-3 py-3 text-xs text-muted">{termText(venue)}</td>
                          <td className="px-3 py-3 text-xs text-muted">
                            <p>{graceLabel(venue)}</p>
                            {venue.subscription?.status === "GRACE" &&
                            venue.subscription.graceEndsAt ? (
                              <p className="mt-0.5 text-warn">
                                до {dateTime(venue.subscription.graceEndsAt)}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex flex-wrap gap-2">{venueButtons(venue, "sm")}</div>
                          </td>
                        </tr>
                        {open ? (
                          <tr>
                            <td colSpan={5} className="px-3 pt-0 pb-4">
                              {manualPanel(venue)}
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col gap-3 xl:hidden">
              {venues.map((venue) => {
                const tone = venueTone(venue);
                const open = openVenueId === venue.id;
                return (
                  <article
                    key={venue.id}
                    className={cx(
                      "flex flex-col gap-3 rounded-xl border p-4",
                      tone === "warn"
                        ? "border-warn/40 bg-warn-soft/40"
                        : tone === "danger"
                          ? "border-danger/40 bg-danger-soft/40"
                          : "border-line bg-surface-2/40",
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-semibold [overflow-wrap:anywhere] text-fg">
                          {venue.name}
                        </h3>
                        <p className="mt-0.5 text-sm [overflow-wrap:anywhere] text-muted">
                          {venue.organization.name} · <code>/r/{venue.slug}</code>
                        </p>
                      </div>
                      <SubscriptionBadge status={venue.subscription?.status} />
                    </div>
                    <p className="text-sm [overflow-wrap:anywhere] text-muted">{termText(venue)}</p>
                    <p className="text-xs text-muted">
                      Льготный период: {graceLabel(venue)}
                      {venue.subscription?.status === "GRACE" && venue.subscription.graceEndsAt ? (
                        <span className="text-warn">
                          {" "}
                          · до {dateTime(venue.subscription.graceEndsAt)}
                        </span>
                      ) : null}
                    </p>
                    <div className="flex flex-wrap gap-2">{venueButtons(venue, "md")}</div>
                    {open ? manualPanel(venue) : null}
                  </article>
                );
              })}
            </div>
          </>
        ) : (
          <EmptyState title="Заведений нет">По заданным фильтрам заведений нет.</EmptyState>
        )}
        {venuePagination}
      </Card>

      <Card>
        <CardHeader
          title="Счета"
          description="Счета, ожидающие оплаты, выделены оранжевым. После получения денег отметьте счёт оплаченным."
        />
        {invoices.length ? (
          <>
            <div className="hidden xl:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-line text-xs tracking-wide text-faint uppercase">
                  <tr>
                    <th className="px-3 py-3 font-medium">Заведение</th>
                    <th className="px-3 py-3 font-medium">Тариф</th>
                    <th className="px-3 py-3 font-medium">Выставлен</th>
                    <th className="px-3 py-3 text-right font-medium">Сумма</th>
                    <th className="px-3 py-3 font-medium">Статус</th>
                    <th className="px-3 py-3 font-medium">Действие</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {invoices.map((invoice) => (
                    <tr
                      key={invoice.id}
                      className={cx("align-top", invoice.status === "PENDING" && "bg-warn-soft/40")}
                    >
                      <td
                        className={cx(
                          "border-l-[3px] border-l-transparent px-3 py-3",
                          invoice.status === "PENDING" && "border-l-warn",
                        )}
                      >
                        <p className="font-medium [overflow-wrap:anywhere] text-fg">
                          {invoice.venueName}
                        </p>
                        <p className="mt-0.5 text-xs [overflow-wrap:anywhere] text-muted">
                          {invoice.venueSlug}
                        </p>
                        {invoice.comment ? (
                          <p className="mt-1 text-xs [overflow-wrap:anywhere] text-muted">
                            {invoice.comment}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-3 py-3 text-xs text-muted">
                        {getPlanCodeLabel(invoice.planCode)} · {BILLING_PLAN_LABELS[invoice.plan]}
                      </td>
                      <td className="px-3 py-3 text-xs text-muted">{dateOnly(invoice.issuedAt)}</td>
                      <td className="px-3 py-3 text-right font-semibold whitespace-nowrap text-fg">
                        {formatKopecks(invoice.amountKopecks)}
                      </td>
                      <td className="px-3 py-3">
                        <Badge tone={INVOICE_TONES[invoice.status]}>
                          {INVOICE_STATUS_LABELS[invoice.status]}
                        </Badge>
                      </td>
                      <td className="px-3 py-3">{payButton(invoice, "sm")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col gap-3 xl:hidden">
              {invoices.map((invoice) => (
                <article
                  key={invoice.id}
                  className={cx(
                    "flex flex-col gap-3 rounded-xl border p-4",
                    invoice.status === "PENDING"
                      ? "border-warn/40 bg-warn-soft/40"
                      : "border-line bg-surface-2/40",
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold [overflow-wrap:anywhere] text-fg">
                        {invoice.venueName}
                      </p>
                      <p className="mt-0.5 text-xs [overflow-wrap:anywhere] text-muted">
                        {invoice.venueSlug} · {getPlanCodeLabel(invoice.planCode)} ·{" "}
                        {BILLING_PLAN_LABELS[invoice.plan]} · выставлен {dateOnly(invoice.issuedAt)}
                      </p>
                    </div>
                    <Badge tone={INVOICE_TONES[invoice.status]}>
                      {INVOICE_STATUS_LABELS[invoice.status]}
                    </Badge>
                  </div>
                  {invoice.comment ? (
                    <p className="text-xs [overflow-wrap:anywhere] text-muted">{invoice.comment}</p>
                  ) : null}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <strong className="text-lg text-fg">
                      {formatKopecks(invoice.amountKopecks)}
                    </strong>
                    {payButton(invoice, "md")}
                  </div>
                </article>
              ))}
            </div>
          </>
        ) : (
          <EmptyState title="Счетов пока нет">Выставленные счета появятся здесь.</EmptyState>
        )}
        {invoicePagination}
      </Card>

      {confirm?.kind === "pay" ? (
        <ConfirmDialog
          title="Подтвердить оплату?"
          message={`Подтвердить получение оплаты по счёту ${formatKopecks(confirm.invoice.amountKopecks)} («${confirm.invoice.venueName}»)? Доступ к меню будет активирован.`}
          confirmLabel="Подтвердить оплату"
          tone="primary"
          onConfirm={() => void confirmInvoice(confirm.invoice.id)}
          onCancel={() => setConfirm(null)}
        />
      ) : null}
      {confirm?.kind === "suspend" ? (
        <ConfirmDialog
          title="Приостановить меню?"
          message={`Приостановить меню «${confirm.venue.name}»? Гости увидят нейтральную заглушку.`}
          confirmLabel="Приостановить"
          onConfirm={() => applyManualAction(confirm.venue, true)}
          onCancel={() => setConfirm(null)}
        />
      ) : null}
    </div>
  );
}
