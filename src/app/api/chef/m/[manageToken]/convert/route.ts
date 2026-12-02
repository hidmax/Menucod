import type { WeightUnit } from "@prisma/client";
import { after } from "next/server";

import { logAudit, logAuditSafe } from "@/lib/audit";
import { authErrorResponse, requireAuth } from "@/lib/auth/guards";
import { attachPhotosFromYandex } from "@/lib/chef/photos";
import {
  assertMenuWritable,
  menuMutationErrorResponse,
  revalidatePublicMenu,
  requireMenuVenueAccess,
} from "@/lib/menu/access";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/security/json-body";
import { hasTrustedOrigin } from "@/lib/security/origin";

type RouteContext = { params: Promise<{ manageToken: string }> };

const noStore = { "Cache-Control": "private, no-store" };

function jsonError(message: string, status: number): Response {
  return Response.json({ error: message }, { status, headers: noStore });
}

type VariantJson = {
  label: string;
  priceKopecks: number;
  weightValue: number | null;
  weightUnit: WeightUnit | null;
};

/**
 * POST /api/chef/m/[manageToken]/convert
 * «Превратить в меню»: переносит заполненную форму в реальное меню заведения —
 * создаёт разделы (Category) и блюда (Dish). После этого форма закрывается (convertedAt),
 * правки через ссылку шефа больше не принимаются.
 *
 * Тело (опционально): { withPhotos: boolean } — дополнительно перенести фото из
 * Яндекс.Диска в меню (готовые WebP копируются в S3 напрямую, без обработки).
 * Требует входа и доступа к заведению (владелец/менеджер).
 */
export async function POST(request: Request, context: RouteContext): Promise<Response> {
  const { manageToken } = await context.params;

  if (!hasTrustedOrigin(request)) {
    return jsonError("Недоверенный источник запроса.", 403);
  }

  try {
    const user = await requireAuth();

    const convertLimit = await checkRateLimit(`chef:convert:user:${user.id}`, 10, 60 * 60 * 1000);
    if (!convertLimit.allowed) {
      return Response.json(
        { error: "Слишком много конвертаций. Подождите немного." },
        {
          status: 429,
          headers: { ...noStore, "Retry-After": String(convertLimit.retryAfterSeconds) },
        },
      );
    }

    const collection = await prisma.chefCollection.findUnique({
      where: { manageToken },
      include: { items: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] } },
    });
    if (!collection) return jsonError("Ссылка управления не найдена.", 404);
    if (collection.convertedAt) return jsonError("Форма уже преобразована в меню.", 409);
    if (!collection.venueId) {
      return jsonError("Форма не привязана к заведению. Создайте её из настроек заведения.", 400);
    }

    const grant = await requireMenuVenueAccess(collection.venueId, user);
    await assertMenuWritable(collection.venueId, user);

    const body = await readJsonBody(request);
    const withPhotos = body.ok
      ? Boolean((body.value as { withPhotos?: boolean } | null)?.withPhotos)
      : false;

    // Группируем заполненные блюда по разделам; без названия — пропускаем.
    const groups = new Map<string, typeof collection.items>();
    let skipped = 0;
    for (const item of collection.items) {
      if (!item.name.trim()) {
        skipped++;
        continue;
      }
      const key = item.category.trim() || "Без раздела";
      const list = groups.get(key) ?? [];
      list.push(item);
      groups.set(key, list);
    }

    if (groups.size === 0) {
      return jsonError("Нет заполненных блюд (с названием) для переноса в меню.", 400);
    }

    const result = await prisma.$transaction(
      async (tx) => {
        const itemToDishId = new Map<string, string>();
        let categories = 0;
        let dishes = 0;
        let categorySort = 0;

        for (const [categoryName, items] of groups) {
          const category = await tx.category.create({
            data: {
              venueId: collection.venueId!,
              name: categoryName,
              sortOrder: categorySort * 10,
            },
          });
          categories++;
          categorySort++;

          let dishSort = 0;
          for (const item of items) {
            const variants = (item.variants as unknown as VariantJson[]) ?? [];
            const hasVariants = variants.length > 0;

            const dish = await tx.dish.create({
              data: {
                categoryId: category.id,
                name: item.name,
                description: item.description || null,
                basePriceKopecks: hasVariants ? null : item.priceKopecks,
                weightValues: !hasVariants && item.weightValue != null ? [item.weightValue] : [],
                weightUnit: !hasVariants && item.weightValue != null ? item.weightUnit : null,
                calories: item.calories,
                proteins: item.proteins,
                fats: item.fats,
                carbs: item.carbs,
                spiciness: item.spiciness,
                allergens: item.allergens,
                sortOrder: dishSort * 10,
              },
            });
            itemToDishId.set(item.id, dish.id);
            dishes++;
            dishSort++;

            if (hasVariants) {
              for (const [variantIndex, variant] of variants.entries()) {
                await tx.dishVariant.create({
                  data: {
                    dishId: dish.id,
                    label: variant.label,
                    priceKopecks: variant.priceKopecks,
                    weightValues: variant.weightValue != null ? [variant.weightValue] : [],
                    weightUnit: variant.weightValue != null ? variant.weightUnit : null,
                    sortOrder: variantIndex * 10,
                  },
                });
              }
            }
          }
        }

        await tx.chefCollection.update({
          where: { id: collection.id },
          data: { convertedAt: new Date() },
        });

        return { categories, dishes, skipped, itemToDishId };
      },
      { timeout: 30_000 },
    );

    const { itemToDishId, ...summary } = result;

    await logAudit(user.id, "CHEF_FORM_CONVERTED", "Venue", collection.venueId, {
      collectionId: collection.id,
      categories: summary.categories,
      dishes: summary.dishes,
      skipped: summary.skipped,
      withPhotos: withPhotos && Boolean(collection.sourceUrl),
    });

    revalidatePublicMenu(grant.venue.slug);

    // Перенос фото — в фоне, после ответа (скачивание может занять время).
    const photosQueued = withPhotos && Boolean(collection.sourceUrl);
    if (photosQueued) {
      after(async () => {
        try {
          const photoResult = await attachPhotosFromYandex(
            collection.id,
            collection.sourceUrl!,
            collection.venueId!,
            itemToDishId,
          );
          await logAuditSafe(user.id, "CHEF_PHOTOS_ATTACHED", "Venue", collection.venueId!, {
            collectionId: collection.id,
            attached: photoResult.attached,
            skipped: photoResult.skipped,
          });
          revalidatePublicMenu(grant.venue.slug);
        } catch (error) {
          console.error("[chef:convert] photo attach failed", error);
        }
      });
    }

    return Response.json({ data: { ...summary, photosQueued } }, { headers: noStore });
  } catch (error) {
    return (
      authErrorResponse(error) ??
      menuMutationErrorResponse(error) ??
      jsonError("Не удалось преобразовать форму в меню.", 500)
    );
  }
}
