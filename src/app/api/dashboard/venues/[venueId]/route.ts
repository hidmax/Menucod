import { Prisma } from "@prisma/client";

import { logAudit } from "@/lib/audit";
import { authErrorResponse, requireAuth } from "@/lib/auth/guards";
import { hasTrustedOrigin } from "@/lib/security/origin";
import { readJsonBody } from "@/lib/security/json-body";
import { prisma } from "@/lib/prisma";
import { requireVenueSettingsAccess } from "@/lib/venues/access";
import { normalizeVenueContacts, normalizeVenueTheme, venueImageUrl } from "@/lib/venues/settings";
import { assertSlugAvailable, SlugConflictError } from "@/lib/venues/slug";
import { revalidatePublicMenu } from "@/lib/menu/access";
import { invalidateAll, invalidateSlug } from "@/lib/slug-history/resolver";
import { venueSettingsSchema } from "@/lib/venues/validation";

type RouteContext = {
  params: Promise<{ venueId: string }>;
};

function jsonError(
  message: string,
  status: number,
  fieldErrors?: Record<string, string[]>,
): Response {
  return Response.json(
    { error: message, ...(fieldErrors ? { fieldErrors } : {}) },
    { status, headers: { "Cache-Control": "private, no-store" } },
  );
}

class OrganizationAccessError extends Error {}

function validOwnedImageKey(
  venueId: string,
  preset: "logo" | "header",
  key: string | null,
): boolean {
  if (key === null) return true;
  const escapedVenueId = venueId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^venues/${escapedVenueId}/${preset}/[0-9a-f-]{36}\\.webp$`).test(key);
}

async function venueSettingsJson(venueId: string, user: Awaited<ReturnType<typeof requireAuth>>) {
  await requireVenueSettingsAccess(venueId, user);
  const venue = await prisma.venue.findFirst({
    where: { id: venueId, deletedAt: null, organization: { deletedAt: null } },
    select: {
      id: true,
      name: true,
      slug: true,
      organizationId: true,
      organization: { select: { name: true } },
      themeJson: true,
      contactsJson: true,
      slugHistory: { select: { oldSlug: true, createdAt: true }, orderBy: { createdAt: "desc" } },
      subscription: {
        select: {
          status: true,
          plan: true,
          planCode: true,
          trialEndsAt: true,
          currentPeriodEnd: true,
          graceEndsAt: true,
        },
      },
    },
  });

  if (!venue) return null;
  const theme = normalizeVenueTheme(venue.themeJson);
  return {
    ...venue,
    theme: {
      ...theme,
      logoUrl: venueImageUrl(theme.logoKey),
      coverUrl: venueImageUrl(theme.coverKey),
    },
    contacts: normalizeVenueContacts(venue.contactsJson),
  };
}

export async function GET(_request: Request, context: RouteContext): Promise<Response> {
  try {
    const user = await requireAuth();
    const { venueId } = await context.params;
    const venue = await venueSettingsJson(venueId, user);
    if (!venue) return jsonError("Заведение не найдено.", 404);
    return Response.json({ data: venue }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return authErrorResponse(error) ?? jsonError("Не удалось загрузить настройки заведения.", 500);
  }
}

export async function PATCH(request: Request, context: RouteContext): Promise<Response> {
  if (!hasTrustedOrigin(request)) {
    return jsonError("Недоверенный источник запроса.", 403);
  }

  let previousSlug: string | null = null;
  try {
    const user = await requireAuth();
    const { venueId } = await context.params;
    await requireVenueSettingsAccess(venueId, user);

    const body = await readJsonBody(request);
    if (!body.ok) return jsonError(body.error, body.status);
    const parsed = venueSettingsSchema.safeParse(body.value);
    if (!parsed.success) {
      return jsonError(
        "Проверьте настройки заведения.",
        400,
        parsed.error.flatten().fieldErrors as Record<string, string[]>,
      );
    }

    if (
      !validOwnedImageKey(venueId, "logo", parsed.data.theme.logoKey) ||
      !validOwnedImageKey(venueId, "header", parsed.data.theme.coverKey)
    ) {
      return jsonError("Выберите изображение, загруженное в это заведение.", 400);
    }

    const updated = await prisma.$transaction(
      async (tx) => {
        const current = await tx.venue.findFirst({
          where: { id: venueId, deletedAt: null },
          select: { slug: true, organizationId: true },
        });
        if (!current) throw new Error("VENUE_NOT_FOUND");
        previousSlug = current.slug;

        const organization = await tx.organization.findFirst({
          where: {
            id: parsed.data.organizationId,
            deletedAt: null,
            ...(user.globalRole === "OWNER" ? {} : { ownerUserId: user.id }),
          },
          select: { id: true },
        });
        if (!organization) throw new OrganizationAccessError();

        await assertSlugAvailable(tx, parsed.data.slug, venueId);
        if (current.slug !== parsed.data.slug) {
          const ownAlias = await tx.slugHistory.findUnique({
            where: { oldSlug: parsed.data.slug },
            select: { id: true, venueId: true },
          });
          if (ownAlias?.venueId === venueId) {
            await tx.slugHistory.delete({ where: { id: ownAlias.id } });
          }

          const existingOldSlug = await tx.slugHistory.findUnique({
            where: { oldSlug: current.slug },
            select: { venueId: true },
          });
          if (!existingOldSlug) {
            await tx.slugHistory.create({ data: { venueId, oldSlug: current.slug } });
          } else if (existingOldSlug.venueId !== venueId) {
            throw new SlugConflictError();
          }
        }

        const venue = await tx.venue.update({
          where: { id: venueId },
          data: {
            name: parsed.data.name,
            slug: parsed.data.slug,
            organizationId: organization.id,
            themeJson: parsed.data.theme,
            contactsJson: parsed.data.contacts,
          },
          select: { id: true, name: true, slug: true, organizationId: true },
        });

        if (current.slug !== venue.slug) {
          await logAudit(
            user.id,
            "VENUE_SLUG_CHANGED",
            "Venue",
            venue.id,
            {
              oldSlug: current.slug,
              newSlug: venue.slug,
            },
            tx,
          );
        }

        await logAudit(
          user.id,
          "VENUE_SETTINGS_UPDATED",
          "Venue",
          venue.id,
          {
            nameChanged: true,
            organizationChanged: current.organizationId !== venue.organizationId,
            themeUpdated: true,
            contactsUpdated: true,
          },
          tx,
        );

        return venue;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    // Инвалидация только после успешного коммита, иначе кэш опередит транзакцию.
    if (previousSlug && previousSlug !== updated.slug) {
      await invalidateSlug(previousSlug);
    }
    await invalidateSlug(updated.slug);
    // Тема, баннеры, контакты и slug — всё видно на публичной странице.
    revalidatePublicMenu(updated.slug);

    return Response.json({ data: updated }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (
      error instanceof SlugConflictError ||
      (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
    ) {
      return jsonError("Этот slug уже используется или зарезервирован как алиас.", 409);
    }
    if (error instanceof Error && error.message === "VENUE_NOT_FOUND") {
      return jsonError("Заведение не найдено.", 404);
    }
    if (error instanceof OrganizationAccessError) {
      return jsonError("Нет доступа к выбранной организации.", 403);
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      console.error("[venues] update failed", error);
    }
    return authErrorResponse(error) ?? jsonError("Не удалось сохранить настройки заведения.", 500);
  }
}

export async function DELETE(request: Request, context: RouteContext): Promise<Response> {
  if (!hasTrustedOrigin(request)) {
    return jsonError("Недоверенный источник запроса.", 403);
  }

  try {
    const user = await requireAuth();
    const { venueId } = await context.params;
    const grant = await requireVenueSettingsAccess(venueId, user);
    await prisma.$transaction(async (tx) => {
      await tx.venue.update({
        where: { id: grant.venue.id },
        data: { deletedAt: new Date() },
      });
      await logAudit(user.id, "VENUE_ARCHIVED", "Venue", venueId, {}, tx);
    });
    // Все старые slug заведения могли быть закэшированы; архив редкий — полная инвалидация.
    await invalidateAll();
    return new Response(null, { status: 204 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      console.error("[venues] archive failed", error);
    }
    return authErrorResponse(error) ?? jsonError("Не удалось архивировать заведение.", 500);
  }
}
