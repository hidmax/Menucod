import { Prisma } from "@prisma/client";
import { z } from "zod";

import { logAudit } from "@/lib/audit";
import { authErrorResponse, requireAuth } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { hasTrustedOrigin } from "@/lib/security/origin";
import { readJsonBody } from "@/lib/security/json-body";
import { requireVenueSettingsAccess } from "@/lib/venues/access";
import { SlugConflictError, assertSlugAvailable } from "@/lib/venues/slug";
import { invalidateSlug } from "@/lib/slug-history/resolver";
import { venueSlugSchema } from "@/lib/venues/validation";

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

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  if (!hasTrustedOrigin(request)) {
    return jsonError("Недоверенный источник запроса.", 403);
  }

  try {
    const user = await requireAuth();
    const { venueId } = await context.params;
    await requireVenueSettingsAccess(venueId, user);

    const body = await readJsonBody(request);
    if (!body.ok) return jsonError(body.error, body.status);
    const parsed = z.object({ slug: venueSlugSchema }).safeParse(body.value);
    if (!parsed.success) {
      return jsonError(
        "Проверьте alias slug.",
        400,
        parsed.error.flatten().fieldErrors as Record<string, string[]>,
      );
    }

    await prisma.$transaction(
      async (tx) => {
        const venue = await tx.venue.findFirst({
          where: { id: venueId, deletedAt: null },
          select: { slug: true },
        });
        if (!venue) throw new Error("VENUE_NOT_FOUND");
        if (venue.slug === parsed.data.slug) throw new Error("ALIAS_IS_CURRENT_SLUG");

        await assertSlugAvailable(tx, parsed.data.slug);
        const alias = await tx.slugHistory.create({
          data: { venueId, oldSlug: parsed.data.slug },
        });
        await logAudit(
          user.id,
          "VENUE_ALIAS_ADDED",
          "Venue",
          venueId,
          {
            alias: alias.oldSlug,
            currentSlug: venue.slug,
          },
          tx,
        );
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    // Новый алиас мог быть закэширован как «не найден».
    await invalidateSlug(parsed.data.slug);

    return Response.json({ data: { slug: parsed.data.slug } }, { status: 201 });
  } catch (error) {
    if (
      error instanceof SlugConflictError ||
      (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
    ) {
      return jsonError("Этот slug уже занят или зарегистрирован как алиас.", 409);
    }
    if (error instanceof Error && error.message === "VENUE_NOT_FOUND") {
      return jsonError("Заведение не найдено.", 404);
    }
    if (error instanceof Error && error.message === "ALIAS_IS_CURRENT_SLUG") {
      return jsonError("Alias совпадает с текущим slug.", 400);
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      console.error("[venues] alias create failed", error);
    }
    return authErrorResponse(error) ?? jsonError("Не удалось добавить alias.", 500);
  }
}
