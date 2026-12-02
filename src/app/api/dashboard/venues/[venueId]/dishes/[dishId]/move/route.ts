import { Prisma } from "@prisma/client";
import { z } from "zod";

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

type RouteContext = { params: Promise<{ venueId: string; dishId: string }> };

const moveSchema = z.object({ categoryId: z.string().min(1).max(64) });

class MoveNotFoundError extends Error {}

/** Переносит блюдо в другую категорию, в конец её списка. */
export async function PATCH(request: Request, context: RouteContext): Promise<Response> {
  if (!hasTrustedOrigin(request)) return menuJsonError("Недоверенный источник запроса.", 403);

  try {
    const { venueId, dishId } = await context.params;
    const { user, grant } = await requireMenuGrant(venueId);
    const body = await readJsonBody(request);
    if (!body.ok) return menuJsonError(body.error, body.status);
    const parsed = moveSchema.safeParse(body.value);
    if (!parsed.success) return menuJsonError("Укажите категорию для переноса.", 400);

    const moved = await prisma.$transaction(
      async (tx) => {
        await assertMenuWritable(venueId, user, tx);
        const dish = await tx.dish.findFirst({
          where: { id: dishId, deletedAt: null, category: { venueId, deletedAt: null } },
          select: { id: true, categoryId: true },
        });
        const target = await tx.category.findFirst({
          where: { id: parsed.data.categoryId, venueId, deletedAt: null },
          select: { id: true },
        });
        if (!dish || !target) throw new MoveNotFoundError();
        if (dish.categoryId === target.id) return { id: dish.id, categoryId: target.id };

        const last = await tx.dish.findFirst({
          where: { categoryId: target.id, deletedAt: null },
          orderBy: { sortOrder: "desc" },
          select: { sortOrder: true },
        });
        const updated = await tx.dish.update({
          where: { id: dish.id },
          data: { categoryId: target.id, sortOrder: (last?.sortOrder ?? -10) + 10 },
          select: { id: true, categoryId: true },
        });
        await logAudit(
          user.id,
          "MENU_DISH_UPDATED",
          "Dish",
          dish.id,
          { venueId, categoryChanged: true, moved: true },
          tx,
        );
        return updated;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );

    revalidatePublicMenu(grant.venue.slug);
    return Response.json({ data: moved }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof MoveNotFoundError) {
      return menuJsonError("Блюдо или категория не найдены в этом заведении.", 404);
    }
    return menuRouteError(error, "Не удалось перенести блюдо.");
  }
}
