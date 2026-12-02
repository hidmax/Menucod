import { Prisma } from "@prisma/client";

import { logAudit } from "@/lib/audit";
import { assertMenuWritable, revalidatePublicMenu } from "@/lib/menu/access";
import { toDishData } from "@/lib/menu/dish-data";
import {
  assertDishImageAttachable,
  replacedDishImage,
  RetiredDishImageError,
  retireUnreferencedDishImage,
} from "@/lib/menu/dish-images";
import {
  hasTrustedOrigin,
  isOwnedDishImageKey,
  menuJsonError,
  menuRouteError,
  readJsonBody,
  requireMenuGrant,
} from "@/lib/menu/http";
import { dishInputSchema } from "@/lib/menu/validation";
import { getPublicUrl } from "@/lib/s3";
import { prisma } from "@/lib/prisma";

type RouteContext = { params: Promise<{ venueId: string; dishId: string }> };

class DishNotFoundError extends Error {}
class CategoryNotFoundError extends Error {}
class VariantNotFoundError extends Error {}

export async function PATCH(request: Request, context: RouteContext): Promise<Response> {
  if (!hasTrustedOrigin(request)) return menuJsonError("Недоверенный источник запроса.", 403);

  try {
    const { venueId, dishId } = await context.params;
    const { user, grant } = await requireMenuGrant(venueId);
    const body = await readJsonBody(request);
    if (!body.ok) return menuJsonError(body.error, body.status);
    const parsed = dishInputSchema.safeParse(body.value);
    if (!parsed.success) {
      return menuJsonError("Проверьте данные блюда.", 400, parsed.error.flatten().fieldErrors);
    }

    let data: ReturnType<typeof toDishData>;
    try {
      data = toDishData(parsed.data);
    } catch (error) {
      return menuJsonError(
        error instanceof Error ? error.message : "Укажите корректную цену.",
        400,
      );
    }
    if (
      parsed.data.image.action === "set" &&
      !isOwnedDishImageKey(venueId, parsed.data.image.key)
    ) {
      return menuJsonError("Выберите фото, загруженное для этого заведения.", 400);
    }

    const newImageKey =
      parsed.data.image.action === "set"
        ? parsed.data.image.key
        : parsed.data.image.action === "remove"
          ? null
          : undefined;
    const newImageUrl = newImageKey ? getPublicUrl(newImageKey) : undefined;

    const { dish: updated, retiredKey } = await prisma.$transaction(
      async (tx) => {
        await assertMenuWritable(venueId, user, tx);
        await tx.$queryRaw(Prisma.sql`
        SELECT d."id" FROM "dishes" d
        JOIN "categories" c ON c."id" = d."categoryId"
        WHERE d."id" = ${dishId} AND c."venueId" = ${venueId}
        FOR UPDATE OF d
      `);
        const current = await tx.dish.findFirst({
          where: {
            id: dishId,
            deletedAt: null,
            category: { venueId, deletedAt: null },
          },
          select: {
            id: true,
            categoryId: true,
            imageKey: true,
            variants: { select: { id: true } },
          },
        });
        if (!current) throw new DishNotFoundError();
        if (newImageKey && newImageKey !== current.imageKey) {
          await assertDishImageAttachable(tx, newImageKey);
        }

        const category = await tx.category.findFirst({
          where: { id: parsed.data.categoryId, venueId, deletedAt: null },
          select: { id: true },
        });
        if (!category) throw new CategoryNotFoundError();

        const keepVariantIds = parsed.data.variants.flatMap(({ id }) => (id ? [id] : []));
        const ownedVariantIds = new Set(current.variants.map(({ id }) => id));
        if (keepVariantIds.some((id) => !ownedVariantIds.has(id))) throw new VariantNotFoundError();
        const updateVariants = data.variants.flatMap((data, index) => {
          const id = parsed.data.variants[index]?.id;
          return id ? [{ where: { id }, data }] : [];
        });
        const createVariants = data.variants.filter((_, index) => !parsed.data.variants[index]?.id);
        const imageFields =
          parsed.data.image.action === "keep"
            ? {}
            : parsed.data.image.action === "remove"
              ? { imageKey: null, imageUrl: null }
              : { imageKey: newImageKey!, imageUrl: newImageUrl! };
        const dish = await tx.dish.update({
          where: { id: current.id },
          data: {
            categoryId: category.id,
            ...data.fields,
            ...imageFields,
            ...(current.categoryId !== category.id
              ? {
                  sortOrder:
                    ((
                      await tx.dish.findFirst({
                        where: { categoryId: category.id, deletedAt: null },
                        orderBy: { sortOrder: "desc" },
                        select: { sortOrder: true },
                      })
                    )?.sortOrder ?? -10) + 10,
                }
              : {}),
            variants: {
              deleteMany: keepVariantIds.length ? { id: { notIn: keepVariantIds } } : {},
              update: updateVariants,
              create: createVariants,
            },
          },
          select: {
            id: true,
            name: true,
            categoryId: true,
            inStopList: true,
            sortOrder: true,
            variants: { select: { id: true }, orderBy: { sortOrder: "asc" } },
          },
        });
        await logAudit(
          user.id,
          "MENU_DISH_UPDATED",
          "Dish",
          dish.id,
          {
            venueId,
            categoryChanged: current.categoryId !== category.id,
            variantCount: data.variants.length,
            imageChanged: parsed.data.image.action !== "keep",
            hasPrice: parsed.data.priceMode !== "none",
          },
          tx,
        );
        return { dish, retiredKey: replacedDishImage(current.imageKey, newImageKey) };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );

    if (retiredKey && isOwnedDishImageKey(venueId, retiredKey)) {
      await retireUnreferencedDishImage(retiredKey);
    }

    revalidatePublicMenu(grant.venue.slug);
    return Response.json({ data: updated });
  } catch (error) {
    if (error instanceof RetiredDishImageError) {
      return menuJsonError("Фото уже удалено. Загрузите его снова.", 409);
    }
    if (error instanceof VariantNotFoundError) {
      return menuJsonError("Вариант блюда не найден. Обновите данные блюда.", 409);
    }
    if (error instanceof DishNotFoundError) return menuJsonError("Блюдо не найдено.", 404);
    if (error instanceof CategoryNotFoundError) {
      return menuJsonError("Категория не найдена в этом заведении.", 404);
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      console.error("[menu] update dish failed", error);
    }
    return menuRouteError(error, "Не удалось сохранить блюдо.");
  }
}

export async function DELETE(request: Request, context: RouteContext): Promise<Response> {
  if (!hasTrustedOrigin(request)) return menuJsonError("Недоверенный источник запроса.", 403);

  try {
    const { venueId, dishId } = await context.params;
    const { user, grant } = await requireMenuGrant(venueId);
    await prisma.$transaction(async (tx) => {
      await assertMenuWritable(venueId, user, tx);
      const owned = await tx.dish.findFirst({
        where: { id: dishId, deletedAt: null, category: { venueId, deletedAt: null } },
        select: { id: true },
      });
      if (!owned) throw new DishNotFoundError();
      await tx.dish.update({ where: { id: dishId }, data: { deletedAt: new Date() } });
      await logAudit(user.id, "MENU_DISH_DELETED", "Dish", dishId, { venueId }, tx);
    });

    revalidatePublicMenu(grant.venue.slug);
    return new Response(null, { status: 204 });
  } catch (error) {
    if (error instanceof DishNotFoundError) return menuJsonError("Блюдо не найдено.", 404);
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      console.error("[menu] delete dish failed", error);
    }
    return menuRouteError(error, "Не удалось удалить блюдо.");
  }
}
