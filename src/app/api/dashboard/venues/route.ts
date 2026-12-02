import { Prisma } from "@prisma/client";

import { logAudit } from "@/lib/audit";
import { authErrorResponse, requireAuth } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { pageNumber } from "@/lib/pagination";
import { hasTrustedOrigin } from "@/lib/security/origin";
import { readJsonBody } from "@/lib/security/json-body";
import { findAccessibleVenue, listAccessibleVenues } from "@/lib/venues/access";
import { assertSlugAvailable, SlugConflictError } from "@/lib/venues/slug";
import { invalidateSlug } from "@/lib/slug-history/resolver";
import { venueCreateSchema } from "@/lib/venues/validation";

const TRIAL_DAYS = 7;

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

export async function GET(request: Request): Promise<Response> {
  try {
    const user = await requireAuth();
    const params = new URL(request.url).searchParams;
    const venueId = params.get("venueId");
    const headers = { "Cache-Control": "private, no-store" };
    if (venueId) {
      const venue = await findAccessibleVenue(user, venueId);
      return venue
        ? Response.json({ data: venue }, { headers })
        : jsonError("Заведение не найдено.", 404);
    }
    const { venues, pagination } = await listAccessibleVenues(
      user,
      pageNumber(params.get("page")),
      params.get("q") ?? undefined,
    );
    return Response.json({ data: venues, pagination }, { headers });
  } catch (error) {
    return authErrorResponse(error) ?? jsonError("Не удалось загрузить заведения.", 500);
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!hasTrustedOrigin(request)) {
    return jsonError("Недоверенный источник запроса.", 403);
  }

  try {
    const user = await requireAuth();
    if (user.globalRole !== "OWNER" && user.globalRole !== "CLIENT") {
      return jsonError(
        "Создавать заведения может владелец организации или владелец платформы.",
        403,
      );
    }
    const body = await readJsonBody(request);
    if (!body.ok) return jsonError(body.error, body.status);
    const parsed = venueCreateSchema.safeParse(body.value);
    if (!parsed.success) {
      return jsonError(
        "Проверьте данные заведения.",
        400,
        parsed.error.flatten().fieldErrors as Record<string, string[]>,
      );
    }

    const organization = await prisma.organization.findFirst({
      where: {
        id: parsed.data.organizationId,
        deletedAt: null,
        ...(user.globalRole === "OWNER" ? {} : { ownerUserId: user.id }),
      },
      select: { id: true },
    });
    if (!organization) {
      return jsonError("Нет доступа к этой организации.", 403);
    }

    const now = new Date();
    const trialEndsAt = new Date(now.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000);

    const venue = await prisma.$transaction(
      async (tx) => {
        await assertSlugAvailable(tx, parsed.data.slug);
        const created = await tx.venue.create({
          data: {
            organizationId: organization.id,
            name: parsed.data.name,
            slug: parsed.data.slug,
            themeJson: {
              backgroundColor: "#FFFFFF",
              textColor: "#1A1A1A",
              accentColor: "#B45309",
              logoKey: null,
              coverKey: null,
            },
            contactsJson: {
              address: "",
              phone: "",
              workingHours: "",
              wifiSsid: "",
              wifiPassword: "",
              telegram: "",
              vk: "",
              whatsapp: "",
              yandexMaps: "",
              twoGis: "",
            },
            subscription: {
              create: {
                status: "TRIAL",
                plan: "MONTH",
                trialEndsAt,
              },
            },
          },
          select: {
            id: true,
            name: true,
            slug: true,
            organizationId: true,
            createdAt: true,
          },
        });
        await logAudit(
          user.id,
          "VENUE_CREATED",
          "Venue",
          created.id,
          {
            name: created.name,
            slug: created.slug,
            organizationId: created.organizationId,
            trialEndsAt,
          },
          tx,
        );
        return created;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    // Slug мог быть закэширован как «не найден» до создания заведения.
    await invalidateSlug(venue.slug);

    return Response.json(
      { data: { ...venue, trialEndsAt } },
      {
        status: 201,
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  } catch (error) {
    if (
      error instanceof SlugConflictError ||
      (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
    ) {
      return jsonError("Этот slug уже используется или зарезервирован как алиас.", 409);
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      console.error("[venues] create failed", error);
    }
    return authErrorResponse(error) ?? jsonError("Не удалось создать заведение.", 500);
  }
}
