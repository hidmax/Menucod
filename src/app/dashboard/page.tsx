import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  Palette,
  Plus,
  QrCode,
  Search,
  Store,
  UtensilsCrossed,
} from "lucide-react";
import type { ReactNode } from "react";

import { SessionExpired } from "@/components/access-state";
import { PageLinks } from "@/components/dashboard/page-links";
import {
  subscriptionTerm,
  VenueBillingSummary,
} from "@/components/dashboard/venue-billing-summary";
import { Badge, SubscriptionBadge } from "@/components/ui/badge";
import { buttonClass, LinkButton } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { inputClass, Select } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentUser, type AuthUser } from "@/lib/auth/guards";
import { cx } from "@/lib/cx";
import { prisma } from "@/lib/prisma";
import { pageNumber, queryValue, type SearchParams } from "@/lib/pagination";
import { findAccessibleVenue, listAccessibleVenues, visibleVenueWhere } from "@/lib/venues/access";

export const metadata: Metadata = {
  title: "Обзор кабинета — DigitalMenu",
};

export const instant = false;

type DashboardPageProps = {
  searchParams: Promise<SearchParams>;
};

const PAGE_SIZES = [10, 25, 50] as const;
const DEFAULT_PAGE_SIZE = 25;

function pageSizeValue(raw: string | undefined) {
  return PAGE_SIZES.find((size) => String(size) === raw) ?? DEFAULT_PAGE_SIZE;
}

function plural(count: number, one: string, few: string, many: string) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

const ROLE_DESCRIPTIONS = {
  OWNER: "Все заведения платформы: статусы подписок, счета и быстрые действия.",
  CLIENT: "Ваши организации и заведения: меню, оформление, QR-коды и подписки.",
  STAFF_MANAGER: "Заведения платформы: правьте меню и стоп-лист и скачивайте QR-коды.",
  PARTNER: "Заведения, к которым вам открыт доступ: меню и QR-коды.",
  AGENT: "Заведения, к которым вам открыт доступ: QR-коды для печати.",
} as const;

function attentionVenues(user: AuthUser, status: "GRACE" | "SUSPENDED") {
  const where = { AND: [visibleVenueWhere(user), { subscription: { status } }] };
  return Promise.all([
    prisma.venue.count({ where }),
    prisma.venue.findMany({
      where,
      select: { id: true, name: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 4,
    }),
  ]).then(([count, items]) => ({ count, items }));
}

export default async function DashboardPage({ searchParams }: DashboardPageProps) {
  const user = await getCurrentUser();
  if (!user) return <SessionExpired />;

  const params = await searchParams;
  const requestedVenueId = queryValue(params, "venueId");
  const search = queryValue(params, "q")?.slice(0, 120);
  const pageSize = pageSizeValue(queryValue(params, "size"));
  const [{ venues, pagination }, selectedVenue, grace, suspended] = await Promise.all([
    listAccessibleVenues(user, pageNumber(queryValue(params, "page")), search, pageSize),
    requestedVenueId ? findAccessibleVenue(user, requestedVenueId) : null,
    attentionVenues(user, "GRACE"),
    attentionVenues(user, "SUSPENDED"),
  ]);
  const billingRows = venues.length
    ? await prisma.venue.findMany({
        where: {
          AND: [
            visibleVenueWhere(user),
            { id: { in: venues.map(({ id }) => id) } },
            user.globalRole === "OWNER" ? {} : { organization: { ownerUserId: user.id } },
          ],
        },
        select: {
          id: true,
          invoices: {
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: 3,
            select: {
              id: true,
              amountKopecks: true,
              planCode: true,
              status: true,
              issuedAt: true,
            },
          },
        },
      })
    : [];
  const invoicesByVenueId = new Map(billingRows.map(({ id, invoices }) => [id, invoices]));
  const canCreate = user.globalRole === "CLIENT" || user.globalRole === "OWNER";
  const canSettings = canCreate;
  const canMenu = user.globalRole !== "AGENT";
  const isPlatformOwner = user.globalRole === "OWNER";
  const billingContactEmail = process.env.BILLING_CONTACT_EMAIL?.trim() || null;

  const selectHref = (venueId: string) => {
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries(params)) {
      if (typeof value === "string" && name !== "venueId") query.set(name, value);
    }
    query.set("venueId", venueId);
    return `/dashboard?${query}`;
  };
  const fallbackHref = venues.length === 0 && canCreate ? "/dashboard/venues/new" : "#venue-list";
  const quickStart: Array<{
    key: string;
    icon: ReactNode;
    title: string;
    description: string;
    href: string;
  }> = [];
  if (canMenu) {
    quickStart.push({
      key: "menu",
      icon: <UtensilsCrossed aria-hidden="true" className="size-5" strokeWidth={1.7} />,
      title: "Настроить меню",
      description: selectedVenue
        ? `«${selectedVenue.name}»: разделы, блюда, цены и стоп-лист`
        : "Выберите заведение в списке ниже, чтобы править его меню",
      href: selectedVenue ? `/dashboard/venues/${selectedVenue.id}/menu` : fallbackHref,
    });
  }
  if (canSettings) {
    quickStart.push({
      key: "settings",
      icon: <Palette aria-hidden="true" className="size-5" strokeWidth={1.7} />,
      title: "Оформление и контакты",
      description: selectedVenue
        ? `«${selectedVenue.name}»: цвета, баннеры, контакты и адрес меню`
        : "Цвета, баннеры и контакты заведения — выберите его в списке",
      href: selectedVenue ? `/dashboard/venues/${selectedVenue.id}/settings` : fallbackHref,
    });
  }
  quickStart.push({
    key: "qr",
    icon: <QrCode aria-hidden="true" className="size-5" strokeWidth={1.7} />,
    title: "Получить QR",
    description: selectedVenue
      ? `«${selectedVenue.name}»: скачайте код для печати`
      : "Скачайте QR-код для печати — выберите заведение в списке",
    href: selectedVenue ? `/dashboard/venues/${selectedVenue.id}/qr` : fallbackHref,
  });

  const venueLinks = (items: Array<{ id: string; name: string }>, total: number) => (
    <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
      {items.map((item) => (
        <Link
          key={item.id}
          href={selectHref(item.id)}
          className="inline-flex min-h-8 items-center font-medium text-fg underline decoration-line-strong underline-offset-4 hover:decoration-fg"
        >
          {item.name}
        </Link>
      ))}
      {total > items.length ? <span>и ещё {total - items.length}</span> : null}
    </span>
  );

  return (
    <main className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Обзор"
        title={`Здравствуйте, ${user.name}`}
        description={ROLE_DESCRIPTIONS[user.globalRole]}
        actions={
          canCreate ? (
            <>
              <LinkButton href="/dashboard/organizations/new" variant="secondary">
                Новая организация
              </LinkButton>
              <LinkButton href="/dashboard/venues/new" variant="primary">
                <Plus aria-hidden="true" className="size-4" />
                Новое заведение
              </LinkButton>
            </>
          ) : null
        }
      />

      {requestedVenueId && !selectedVenue ? (
        <Callout tone="warn">У вас нет доступа к выбранному заведению.</Callout>
      ) : null}

      {suspended.count > 0 ? (
        <Callout
          tone="danger"
          title={`${suspended.count} ${plural(suspended.count, "заведение приостановлено", "заведения приостановлены", "заведений приостановлено")}`}
        >
          Публичное меню этих заведений временно недоступно гостям.{" "}
          {isPlatformOwner ? (
            <Link
              href="/dashboard/billing"
              className="font-semibold text-fg underline underline-offset-4"
            >
              Открыть биллинг
            </Link>
          ) : (
            "Продлите подписку — это делает владелец платформы."
          )}
          {venueLinks(suspended.items, suspended.count)}
        </Callout>
      ) : null}

      {grace.count > 0 ? (
        <Callout
          tone="warn"
          title={`${grace.count} ${plural(grace.count, "заведение требует", "заведения требуют", "заведений требуют")} оплаты`}
        >
          Меню доступно гостям, но редактирование заблокировано до продления подписки.{" "}
          {isPlatformOwner ? (
            <Link
              href="/dashboard/billing"
              className="font-semibold text-fg underline underline-offset-4"
            >
              Открыть биллинг
            </Link>
          ) : null}
          {venueLinks(grace.items, grace.count)}
        </Callout>
      ) : null}

      <section className="grid gap-4 lg:grid-cols-2">
        <Card as="article">
          <CardHeader title="Доступные заведения" />
          <div className="flex items-center gap-4">
            <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <Store aria-hidden="true" className="size-6" strokeWidth={1.7} />
            </span>
            <div className="min-w-0">
              <p className="text-4xl font-semibold tracking-tight text-fg">{pagination.total}</p>
              <p className="mt-0.5 text-sm text-muted">
                {search ? "найдено по запросу" : "всего доступно вам"}
              </p>
            </div>
          </div>
          {canCreate ? (
            <Link
              href="/dashboard/organizations"
              className="mt-4 inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-primary hover:underline"
            >
              <Building2 aria-hidden="true" className="size-4" />
              Организации и заведения
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          ) : null}
        </Card>

        <Card as="article">
          <CardHeader title="Быстрый старт" />
          <ul className="-my-1 flex flex-col divide-y divide-line">
            {quickStart.map((item) => (
              <li key={item.key}>
                <Link
                  href={item.href}
                  className="group -mx-2 flex min-h-14 items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-surface-2"
                >
                  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted group-hover:text-fg">
                    {item.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-fg">{item.title}</span>
                    <span className="block text-xs [overflow-wrap:anywhere] text-muted">
                      {item.description}
                    </span>
                  </span>
                  <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-faint" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </section>

      <div id="venue-list" className="scroll-mt-24">
        <Card>
          <CardHeader
            title="Список заведений"
            description="Отображаются только заведения, к которым есть доступ у вашей учётной записи."
          />

          <form action="/dashboard" className="mb-4 flex flex-wrap items-end gap-3">
            {selectedVenue ? <input type="hidden" name="venueId" value={selectedVenue.id} /> : null}
            <label className="flex min-w-0 flex-1 basis-56 flex-col gap-1.5 text-sm font-medium text-fg">
              Поиск заведений
              <span className="relative">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint"
                />
                <input
                  name="q"
                  defaultValue={search}
                  maxLength={120}
                  placeholder="Название, адрес меню или организация"
                  className={cx(inputClass, "h-10 pl-9 font-normal")}
                />
              </span>
            </label>
            <label className="flex w-28 flex-col gap-1.5 text-sm font-medium text-fg">
              Строк на странице
              <Select name="size" defaultValue={String(pageSize)} className="font-normal">
                {PAGE_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </Select>
            </label>
            <button type="submit" className={buttonClass({ variant: "secondary" })}>
              Найти
            </button>
          </form>

          {venues.length === 0 && search ? (
            <p className="py-5 text-sm text-muted">По запросу ничего не найдено.</p>
          ) : venues.length === 0 ? (
            <EmptyState
              icon={<Store aria-hidden="true" className="size-8" strokeWidth={1.5} />}
              title="Пока нет заведений"
              action={
                canCreate ? (
                  <LinkButton href="/dashboard/organizations/new" variant="primary">
                    Создать организацию
                  </LinkButton>
                ) : null
              }
            >
              {canCreate
                ? "Создайте организацию и добавьте первое заведение — для него автоматически запустится 7-дневный пробный период."
                : "Попросите владельца организации предоставить вам доступ к заведению."}
            </EmptyState>
          ) : (
            <div className="overflow-hidden rounded-xl border border-line">
              <div
                aria-hidden="true"
                className="hidden grid-cols-[minmax(0,2.2fr)_8.5rem_8rem_minmax(0,2fr)_9.5rem] gap-4 border-b border-line bg-surface-2 px-4 py-2.5 text-xs font-semibold tracking-wide text-muted uppercase xl:grid"
              >
                <span>Заведение</span>
                <span>Статус</span>
                <span>Срок</span>
                <span>Счета и продление</span>
                <span className="text-right">Действия</span>
              </div>
              <ul className="divide-y divide-line">
                {venues.map((venue) => {
                  const status = venue.subscription?.status;
                  const term = venue.subscription ? subscriptionTerm(venue.subscription) : null;
                  const selected = selectedVenue?.id === venue.id;
                  return (
                    <li
                      key={venue.id}
                      className={cx(
                        "grid gap-3 border-l-4 px-4 py-4 xl:grid-cols-[minmax(0,2.2fr)_8.5rem_8rem_minmax(0,2fr)_9.5rem] xl:items-start xl:gap-4",
                        status === "GRACE"
                          ? "border-l-warn"
                          : status === "SUSPENDED"
                            ? "border-l-danger"
                            : "border-l-transparent",
                        selected && "bg-surface-2/60",
                      )}
                    >
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2">
                          <Link
                            href={selectHref(venue.id)}
                            className="font-semibold [overflow-wrap:anywhere] text-fg hover:underline"
                          >
                            {venue.name}
                          </Link>
                          {selected ? <Badge tone="primary">Выбрано</Badge> : null}
                        </p>
                        <p className="mt-0.5 text-sm break-words text-muted">
                          {venue.organization.name} · <code>{`/r/${venue.slug}`}</code>
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 xl:contents">
                        <div className="flex items-center">
                          <SubscriptionBadge status={status} />
                        </div>
                        <p className="flex flex-col text-sm text-fg">
                          {term ? (
                            <>
                              <span>до {term.endLabel}</span>
                              <span className="text-xs text-muted">{term.planLabel}</span>
                            </>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </p>
                      </div>
                      <VenueBillingSummary
                        slug={venue.slug}
                        subscription={venue.subscription}
                        invoices={invoicesByVenueId.get(venue.id) ?? null}
                        globalRole={user.globalRole}
                        billingContactEmail={billingContactEmail}
                        showStatus={false}
                      />
                      <div className="flex flex-wrap gap-1.5 xl:justify-end">
                        {canMenu ? (
                          <Link
                            href={`/dashboard/venues/${venue.id}/menu`}
                            className={buttonClass({
                              variant: "secondary",
                              size: "sm",
                              className: "min-h-10 xl:min-h-8",
                            })}
                          >
                            Меню
                          </Link>
                        ) : null}
                        {canSettings ? (
                          <Link
                            href={`/dashboard/venues/${venue.id}/settings`}
                            className={buttonClass({
                              variant: "secondary",
                              size: "sm",
                              className: "min-h-10 xl:min-h-8",
                            })}
                          >
                            Оформление
                          </Link>
                        ) : null}
                        <Link
                          href={`/dashboard/venues/${venue.id}/qr`}
                          className={buttonClass({
                            variant: "secondary",
                            size: "sm",
                            className: "min-h-10 xl:min-h-8",
                          })}
                        >
                          QR-код
                        </Link>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          <PageLinks
            path="/dashboard"
            params={params}
            pageKey="page"
            pagination={pagination}
            label="Страницы заведений"
          />
        </Card>
      </div>
    </main>
  );
}
