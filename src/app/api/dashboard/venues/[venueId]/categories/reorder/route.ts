import { logAudit } from "@/lib/audit";
import { assertMenuWritable, revalidatePublicMenu } from "@/lib/menu/access";
import {
  hasTrustedOrigin,
  menuJsonError,
  menuRouteError,
  readJsonBody,
  requireMenuGrant,
} from "@/lib/menu/http";
import { prisma } from "@/lib/prisma";
import { categoryOrderSchema } from "@/lib/menu/validation";

type RouteContext = { params: Promise<{ venueId: string }> };

export async function PATCH(request: Request, context: RouteContext): Promise<Response> {
  if (!hasTrustedOrigin(request)) return menuJsonError("Недоверенный источник запроса.", 403);

  try {
    const { venueId } = await context.params;
    const { user, grant } = await requireMenuGrant(venueId);
    const body = await readJsonBody(request);
    if (!body.ok) return menuJsonError(body.error, body.status);
    const parsed = categoryOrderSchema.safeParse(body.value);
    if (!parsed.success) {
      return menuJsonError("Некорректный порядок категорий.", 400);
    }
    if (new Set(parsed.data.categoryIds).size !== parsed.data.categoryIds.length) {
      return menuJsonError("Некорректный порядок категорий.", 400);
    }

    await prisma.$transaction(async (tx) => {
      await assertMenuWritable(venueId, user, tx);
      const owned = await tx.category.findMany({
        where: { venueId, deletedAt: null },
        select: { id: true },
      });
      const requestedIds = parsed.data.categoryIds;
      if (
        owned.length !== requestedIds.length ||
        owned.some(({ id }) => !requestedIds.includes(id))
      ) {
        throw new Error("MENU_CATEGORY_ORDER_MISMATCH");
      }

      await Promise.all(
        requestedIds.map((id, index) =>
          tx.category.update({ where: { id }, data: { sortOrder: index * 10 } }),
        ),
      );
      await logAudit(
        user.id,
        "MENU_CATEGORIES_REORDERED",
        "Venue",
        venueId,
        {
          count: requestedIds.length,
        },
        tx,
      );
    });

    revalidatePublicMenu(grant.venue.slug);
    return Response.json({ data: { saved: true } });
  } catch (error) {
    if (error instanceof Error && error.message === "MENU_CATEGORY_ORDER_MISMATCH") {
      return menuJsonError("Список категорий изменился. Обновите страницу и повторите.", 409);
    }
    return menuRouteError(error, "Не удалось изменить порядок категорий.");
  }
}
