import type { Metadata } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";

import { PublicMenuView } from "@/components/menu/public-menu-view";
import { publicMenuCacheTag } from "@/lib/menu/access";
import { normalizeMenuOptions } from "@/lib/menu/options";
import { prisma } from "@/lib/prisma";
import { resolveSlug } from "@/lib/slug-history/resolver";
import { normalizeVenueContacts, normalizeVenueTheme, venueImageUrl } from "@/lib/venues/settings";

export const instant = false;

/**
 * Один запрос по заведению на рендер: React cache() отдаёт его и в метаданные, и в страницу.
 * `use cache` держит результат между запросами; сбрасывается тегом `public-menu:<slug>`
 * при каждом изменении меню, оформления или статуса подписки (revalidatePublicMenu).
 */
const loadVenue = cache(async (slug: string) => {
  "use cache";
  cacheTag(publicMenuCacheTag(slug));
  cacheLife("hours");
  return prisma.venue.findFirst({
    where: { slug, deletedAt: null, organization: { deletedAt: null } },
    select: {
      id: true,
      name: true,
      slug: true,
      themeJson: true,
      contactsJson: true,
      menuOptionsJson: true,
      subscription: { select: { status: true } },
    },
  });
});

/** Категории и блюда публичного меню — тоже кэшируются до инвалидации тем же тегом. */
async function loadMenuData(venueId: string, slug: string) {
  "use cache";
  cacheTag(publicMenuCacheTag(slug));
  cacheLife("hours");

  const [allCategories, dishes] = await Promise.all([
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

  return { allCategories, dishes };
}

type PublicMenuPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: PublicMenuPageProps): Promise<Metadata> {
  const { slug } = await params;
  const venue = await loadVenue(slug);
  if (!venue) {
    // Резервная проверка устаревших slug: основной 301 отдаёт proxy, сюда попадаем только
    // если прокси пропустил (например, кэш был недоступен). Резолвится тем же кэшем.
    const resolved = await resolveSlug(slug, prisma);
    if (resolved) permanentRedirect(`/r/${encodeURIComponent(resolved.currentSlug)}`);
  }

  return {
    title: venue ? `${venue.name} - меню` : "Меню заведения - DigitalMenu",
    description: venue ? `Меню заведения ${venue.name}` : "Электронное меню заведения",
    ...(venue?.subscription?.status === "SUSPENDED"
      ? { robots: { index: false, follow: false } }
      : {}),
  };
}

export default async function PublicMenuPage({ params }: PublicMenuPageProps) {
  const { slug } = await params;
  const venue = await loadVenue(slug);

  if (!venue) {
    // Прямой slug уже проверен выше: сюда попадаем только когда заведения нет, поэтому
    // slug_history здесь — единственный дополнительный запрос, и он идёт через кэш.
    const resolved = await resolveSlug(slug, prisma);
    if (resolved) permanentRedirect(`/r/${encodeURIComponent(resolved.currentSlug)}`);
    notFound();
  }

  if (venue.subscription?.status === "SUSPENDED") {
    return <SuspendedMenu />;
  }

  const { allCategories, dishes } = await loadMenuData(venue.id, venue.slug);
  const categoryIdsWithDishes = new Set(dishes.map(({ categoryId }) => categoryId));
  const categories = allCategories.filter(({ id }) => categoryIdsWithDishes.has(id));
  const theme = normalizeVenueTheme(venue.themeJson);

  return (
    <PublicMenuView
      venue={{
        name: venue.name,
        slug: venue.slug,
        contacts: normalizeVenueContacts(venue.contactsJson),
      }}
      categories={categories}
      dishes={dishes}
      theme={{
        ...theme,
        logoUrl: venueImageUrl(theme.logoKey),
        coverUrl: venueImageUrl(theme.coverKey),
      }}
      options={normalizeMenuOptions(venue.menuOptionsJson)}
    />
  );
}

function SuspendedMenu() {
  return (
    <main className="flex min-h-[70vh] items-center justify-center bg-stone-50 px-5 text-center">
      <section className="max-w-md rounded-3xl border border-stone-200 bg-white p-8 shadow-sm">
        <p className="text-3xl" aria-hidden="true">
          ???
        </p>
        <h1 className="mt-4 text-xl font-semibold">Меню временно недоступно</h1>
        <p className="mt-2 text-sm leading-6 text-stone-600">
          Извините, ресторан приостановил работу меню.
        </p>
      </section>
    </main>
  );
}
