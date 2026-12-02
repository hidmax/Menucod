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
import { stopListSchema } from "@/lib/menu/validation";

type RouteContext = { params: Promise<{ venueId: string; dishId: string }> };

export async function PATCH(request: Request, context: RouteContext): Promise<Response> {
  if (!hasTrustedOrigin(request)) return menuJsonError("Недоверенный источник запроса.", 403);

  try {
    const { venueId, dishId } = await context.params;
    const { user, grant } = await requireMenuGrant(venueId);
    const body = await readJsonBody(request);
    if (!body.ok) return menuJsonError(body.error, body.status);
    const parsed = stopListSchema.safeParse(body.value);
    if (!parsed.success) return menuJsonError("Некорректное значение стоп-листа.", 400);

    const updated = await prisma.$transaction(async (tx) => {
      await assertMenuWritable(venueId, user, tx);
      const owned = await tx.dish.findFirst({
        where: { id: dishId, deletedAt: null, category: { venueId, deletedAt: null } },
        select: { id: true },
      });
      if (!owned) throw new Error("MENU_DISH_NOT_FOUND");

      const dish = await tx.dish.update({
        where: { id: dishId },
        data: { inStopList: parsed.data.inStopList },
        select: { id: true, inStopList: true },
      });
      await logAudit(
        user.id,
        "MENU_DISH_STOP_LIST_UPDATED",
        "Dish",
        dish.id,
        { venueId, inStopList: dish.inStopList },
        tx,
      );
      return dish;
    });

    revalidatePublicMenu(grant.venue.slug);
    return Response.json({ data: updated }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "MENU_DISH_NOT_FOUND") {
      return menuJsonError("Блюдо не найдено.", 404);
    }
    return menuRouteError(error, "Не удалось изменить стоп-лист.");
  }
}
