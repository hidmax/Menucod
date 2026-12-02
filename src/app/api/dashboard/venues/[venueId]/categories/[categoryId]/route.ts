import { Prisma } from "@prisma/client";

import { logAudit } from "@/lib/audit";
import { assertMenuWritable, revalidatePublicMenu } from "@/lib/menu/access";
import {
  menuJsonError,
  menuRouteError,
  requireMenuGrant,
  hasTrustedOrigin,
  isOwnedVenueImageKey,
  readJsonBody,
} from "@/lib/menu/http";
import { deleteObject, getPublicUrl } from "@/lib/s3";
import { prisma } from "@/lib/prisma";
import { categoryInputSchema } from "@/lib/menu/validation";

type RouteContext = { params: Promise<{ venueId: string; categoryId: string }> };

class CategoryHasActiveDishesError extends Error {}

export async function PATCH(request: Request, context: RouteContext): Promise<Response> {
  if (!hasTrustedOrigin(request)) return menuJsonError("Недоверенный источник запроса.", 403);

  try {
    const { venueId, categoryId } = await context.params;
    const { user, grant } = await requireMenuGrant(venueId);
    const body = await readJsonBody(request);
    if (!body.ok) return menuJsonError(body.error, body.status);
    const parsed = categoryInputSchema.safeParse(body.value);
    if (!parsed.success) {
      return menuJsonError("Проверьте данные категории.", 400, parsed.error.flatten().fieldErrors);
    }

    const iconImageKey = parsed.data.iconImageKey;
    if (iconImageKey && !isOwnedVenueImageKey(venueId, "icon", iconImageKey)) {
      return menuJsonError("Выберите иконку, загруженную для этого заведения.", 400);
    }

    const { category, replacedIconKey } = await prisma.$transaction(async (tx) => {
      await assertMenuWritable(venueId, user, tx);
      const owned = await tx.category.findFirst({
        where: { id: categoryId, venueId, deletedAt: null },
        select: { id: true, iconImageKey: true },
      });
      if (!owned) throw new Error("MENU_CATEGORY_NOT_FOUND");

      const updated = await tx.category.update({
        where: { id: categoryId },
        data: {
          name: parsed.data.name,
          iconKey: iconImageKey ? null : parsed.data.iconKey,
          iconImageKey,
          iconImageUrl: iconImageKey ? getPublicUrl(iconImageKey) : null,
        },
        select: {
          id: true,
          name: true,
          iconKey: true,
          iconImageKey: true,
          iconImageUrl: true,
          sortOrder: true,
          isActive: true,
        },
      });
      await logAudit(user.id, "MENU_CATEGORY_UPDATED", "Category", categoryId, { venueId }, tx);
      return {
        category: updated,
        replacedIconKey:
          owned.iconImageKey && owned.iconImageKey !== iconImageKey ? owned.iconImageKey : null,
      };
    });

    // Иконки неизменяемы и принадлежат одному разделу: убираем прежний файл после коммита.
    if (replacedIconKey && isOwnedVenueImageKey(venueId, "icon", replacedIconKey)) {
      await deleteObject(replacedIconKey).catch((error: unknown) => {
        console.error("[menu] old category icon cleanup failed", { key: replacedIconKey, error });
      });
    }

    revalidatePublicMenu(grant.venue.slug);
    return Response.json({ data: category });
  } catch (error) {
    if (error instanceof Error && error.message === "MENU_CATEGORY_NOT_FOUND") {
      return menuJsonError("Категория не найдена.", 404);
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      console.error("[menu] update category failed", error);
    }
    return menuRouteError(error, "Не удалось сохранить категорию.");
  }
}

export async function DELETE(request: Request, context: RouteContext): Promise<Response> {
  if (!hasTrustedOrigin(request)) return menuJsonError("Недоверенный источник запроса.", 403);

  try {
    const { venueId, categoryId } = await context.params;
    const { user, grant } = await requireMenuGrant(venueId);
    await prisma.$transaction(async (tx) => {
      await assertMenuWritable(venueId, user, tx);
      const owned = await tx.category.findFirst({
        where: { id: categoryId, venueId, deletedAt: null },
        select: {
          id: true,
          _count: { select: { dishes: { where: { deletedAt: null } } } },
        },
      });
      if (!owned) throw new Error("MENU_CATEGORY_NOT_FOUND");
      if (owned._count.dishes > 0) throw new CategoryHasActiveDishesError();

      await tx.category.update({ where: { id: categoryId }, data: { deletedAt: new Date() } });
      await logAudit(user.id, "MENU_CATEGORY_DELETED", "Category", categoryId, { venueId }, tx);
    });

    revalidatePublicMenu(grant.venue.slug);
    return new Response(null, { status: 204 });
  } catch (error) {
    if (error instanceof CategoryHasActiveDishesError) {
      return menuJsonError("Сначала переместите или удалите блюда из этой категории.", 409);
    }
    if (error instanceof Error && error.message === "MENU_CATEGORY_NOT_FOUND") {
      return menuJsonError("Категория не найдена.", 404);
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      console.error("[menu] delete category failed", error);
    }
    return menuRouteError(error, "Не удалось удалить категорию.");
  }
}
