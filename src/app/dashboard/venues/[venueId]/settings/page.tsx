import type { Metadata } from "next";

import { AccessDenied, SessionExpired } from "@/components/access-state";
import { buttonClass, LinkButton } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { PageHeader } from "@/components/ui/page-header";
import { SUBSCRIPTION_STATUS_LABELS } from "@/lib/labels";
import { normalizeMenuOptions } from "@/lib/menu/options";
import { VenueSettingsForm } from "@/components/dashboard/venue-settings-form";
import { VenueAliasManager } from "@/components/dashboard/venue-alias-manager";
import { getCurrentUser, isAuthError } from "@/lib/auth/guards";
import type { PublicMenuCategory, PublicMenuDish } from "@/lib/menu/public-types";
import { listManageableOrganizations, requireVenueSettingsAccess } from "@/lib/venues/access";
import { normalizeVenueContacts, normalizeVenueTheme, venueImageUrl } from "@/lib/venues/settings";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = { title: "Настройки заведения — DigitalMenu" };
export const instant = false;

type VenueSettingsPageProps = {
  params: Promise<{ venueId: string }>;
};

export default async function VenueSettingsPage({ params }: VenueSettingsPageProps) {
  const user = await getCurrentUser();
  if (!user) return <SessionExpired />;
  const { venueId } = await params;

  try {
    await requireVenueSettingsAccess(venueId, user);
  } catch (error) {
    if (isAuthError(error)) {
      return (
        <AccessDenied
          message={
            error.status === 404
              ? "Заведение не найдено."
              : "Нет прав на изменение настроек этого заведения."
          }
        />
      );
    }
    throw error;
  }

  const [venue, organizations, categories, dishes] = await Promise.all([
    prisma.venue.findFirst({
      where: { id: venueId, deletedAt: null, organization: { deletedAt: null } },
      select: {
        id: true,
        name: true,
        slug: true,
        organizationId: true,
        themeJson: true,
        contactsJson: true,
        menuOptionsJson: true,
        slugHistory: {
          select: { id: true, oldSlug: true, createdAt: true },
          orderBy: { createdAt: "desc" },
        },
        subscription: {
          select: {
            status: true,
            trialEndsAt: true,
            currentPeriodEnd: true,
            graceEndsAt: true,
          },
        },
      },
    }),
    listManageableOrganizations(user),
    prisma.category.findMany({
      where: { venueId, deletedAt: null, isActive: true },
      select: { id: true, name: true, iconKey: true, iconImageUrl: true, sortOrder: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    }),
    prisma.dish.findMany({
      where: {
        deletedAt: null,
        inStopList: false,
        category: { venueId, deletedAt: null, isActive: true },
      },
      select: {
        id: true,
        categoryId: true,
        name: true,
        description: true,
        imageUrl: true,
        basePriceKopecks: true,
        weightValues: true,
        weightUnit: true,
        calories: true,
        proteins: true,
        fats: true,
        carbs: true,
        spiciness: true,
        allergens: true,
        inStopList: true,
        sortOrder: true,
        variants: {
          select: {
            id: true,
            label: true,
            priceKopecks: true,
            weightValues: true,
            weightUnit: true,
            sortOrder: true,
          },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        },
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    }),
  ]);

  if (!venue) return <AccessDenied message="Заведение не найдено." />;
  const theme = normalizeVenueTheme(venue.themeJson);
  const contacts = normalizeVenueContacts(venue.contactsJson);
  const publicTheme = {
    ...theme,
    logoUrl: venueImageUrl(theme.logoKey),
    coverUrl: venueImageUrl(theme.coverKey),
  };
  const previewCategories: PublicMenuCategory[] = categories;
  const previewDishes: PublicMenuDish[] = dishes;
  const status = venue.subscription?.status;
  const endDate =
    status === "TRIAL"
      ? venue.subscription?.trialEndsAt
      : status === "GRACE"
        ? venue.subscription?.graceEndsAt
        : venue.subscription?.currentPeriodEnd;
  const formattedEnd = endDate
    ? new Intl.DateTimeFormat("ru-RU", { dateStyle: "long", timeZone: "Europe/Moscow" }).format(
        endDate,
      )
    : null;

  return (
    <main className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Оформление и контакты"
        title={venue.name}
        description="Баннер, логотип, цвета, контакты и адрес публичного меню."
        actions={
          <>
            <LinkButton href={`/dashboard/venues/${venue.id}/qr`}>QR-код</LinkButton>
            <a
              href={`/r/${encodeURIComponent(venue.slug)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass({ variant: "primary" })}
            >
              Открыть меню
            </a>
          </>
        }
      />

      {venue.subscription ? (
        <Callout
          tone={status === "SUSPENDED" ? "danger" : status === "GRACE" ? "warn" : "info"}
          title={`${SUBSCRIPTION_STATUS_LABELS[venue.subscription.status]}${formattedEnd ? ` · до ${formattedEnd}` : ""}`}
        >
          {status === "GRACE"
            ? "Меню доступно гостям, но редактирование временно заблокировано. Продлите подписку."
            : status === "SUSPENDED"
              ? "Публичное меню скрыто от гостей до продления подписки."
              : status === "TRIAL"
                ? "Пробный период: все возможности доступны."
                : null}
        </Callout>
      ) : null}

      <VenueSettingsForm
        menuLocked={user.globalRole !== "OWNER" && (status === "GRACE" || status === "SUSPENDED")}
        venueId={venue.id}
        organizations={organizations.map(({ id, name }) => ({ id, name }))}
        initial={{
          name: venue.name,
          slug: venue.slug,
          organizationId: venue.organizationId,
          theme: publicTheme,
          contacts,
        }}
        preview={{
          venue: { name: venue.name, slug: venue.slug, contacts },
          categories: previewCategories,
          dishes: previewDishes,
          theme: publicTheme,
          options: normalizeMenuOptions(venue.menuOptionsJson),
        }}
      />

      <VenueAliasManager venueId={venue.id} aliases={venue.slugHistory} currentSlug={venue.slug} />
    </main>
  );
}
