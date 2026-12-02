import type { Metadata } from "next";

import { AccessDenied, SessionExpired } from "@/components/access-state";
import { MenuBuilder } from "@/components/dashboard/menu-builder";
import { PageHeader } from "@/components/ui/page-header";
import { normalizeMenuOptions } from "@/lib/menu/options";
import { isAuthError, requireAuth } from "@/lib/auth/guards";
import type { AuthUser } from "@/lib/auth/guards";
import { requireMenuVenueAccess } from "@/lib/menu/access";
import { prisma } from "@/lib/prisma";
import { normalizeVenueContacts, normalizeVenueTheme, venueImageUrl } from "@/lib/venues/settings";

export const metadata: Metadata = { title: "Конструктор меню — DigitalMenu" };
export const instant = false;

type MenuPageProps = {
  params: Promise<{ venueId: string }>;
};

export default async function VenueMenuPage({ params }: MenuPageProps) {
  let user: AuthUser;
  try {
    user = await requireAuth();
  } catch (error) {
    if (isAuthError(error)) return <SessionExpired />;
    throw error;
  }

  const { venueId } = await params;
  try {
    await requireMenuVenueAccess(venueId, user);
  } catch (error) {
    if (isAuthError(error)) {
      return (
        <AccessDenied message="Заведение не найдено или у вас нет доступа к редактору меню." />
      );
    }
    throw error;
  }

  const [venue, categories, dishes] = await Promise.all([
    prisma.venue.findFirst({
      where: { id: venueId, deletedAt: null, organization: { deletedAt: null } },
      select: {
        name: true,
        slug: true,
        menuOptionsJson: true,
        themeJson: true,
        contactsJson: true,
        subscription: { select: { status: true } },
      },
    }),
    prisma.category.findMany({
      where: { venueId, deletedAt: null },
      select: {
        id: true,
        name: true,
        iconKey: true,
        iconImageKey: true,
        iconImageUrl: true,
        sortOrder: true,
        isActive: true,
        _count: { select: { dishes: { where: { deletedAt: null } } } },
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    }),
    prisma.dish.findMany({
      where: { deletedAt: null, category: { venueId, deletedAt: null } },
      select: {
        id: true,
        categoryId: true,
        name: true,
        description: true,
        imageUrl: true,
        imageKey: true,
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
        category: { select: { name: true } },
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
  const subscriptionStatus = venue.subscription?.status ?? null;
  const locked =
    user.globalRole !== "OWNER" &&
    (subscriptionStatus === "GRACE" || subscriptionStatus === "SUSPENDED");

  return (
    <main className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Конструктор меню"
        title={venue.name}
        description="Разделы, блюда, цены и стоп-лист. Справа — как меню выглядит на телефоне гостя."
      />

      <MenuBuilder
        venueId={venueId}
        initialCategories={categories.map((category) => ({
          id: category.id,
          name: category.name,
          iconKey: category.iconKey,
          iconImageKey: category.iconImageKey,
          iconImageUrl: category.iconImageUrl,
          sortOrder: category.sortOrder,
          isActive: category.isActive,
          dishCount: category._count.dishes,
        }))}
        initialDishes={dishes}
        initialOptions={normalizeMenuOptions(venue.menuOptionsJson)}
        locked={locked}
        subscriptionStatus={subscriptionStatus}
        previewVenue={{ name: venue.name, slug: venue.slug, contacts }}
        previewTheme={{
          ...theme,
          logoUrl: venueImageUrl(theme.logoKey),
          coverUrl: venueImageUrl(theme.coverKey),
        }}
      />
    </main>
  );
}
