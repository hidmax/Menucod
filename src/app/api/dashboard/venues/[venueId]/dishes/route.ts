import { Prisma } from "@prisma/client";

import { logAudit } from "@/lib/audit";
import { assertMenuWritable, revalidatePublicMenu } from "@/lib/menu/access";
import { toDishData } from "@/lib/menu/dish-data";
import { assertDishImageAttachable, RetiredDishImageError } from "@/lib/menu/dish-images";
import {
  hasTrustedOrigin,
  isOwnedDishImageKey,
  menuJsonError,
  menuRouteError,
  readJsonBody,
  requireMenuGrant,
} from "@/lib/menu/http";
import { normalizeMenuSearch } from "@/lib/menu/money";
import { dishInputSchema } from "@/lib/menu/validation";
import { getPublicUrl } from "@/lib/s3";
import { prisma } from "@/lib/prisma";

type RouteContext = { params: Promise<{ venueId: string }> };

function invalidPriceResponse(error: unknown): Response {
  return menuJsonError(error instanceof Error ? error.message : "Укажите корректную цену.", 400);
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  try {
    const { venueId } = await context.params;
    await requireMenuGrant(venueId);
    const params = new URL(request.url).searchParams;
    const categoryId = params.get("categoryId");
    const stopOnly = params.get("stopOnly") === "1";
    const query = normalizeMenuSearch(params.get("q") ?? "");

    if (categoryId) {
      const category = await prisma.category.findFirst({
        where: { id: categoryId, venueId, deletedAt: null },
        select: { id: true },
      });
      if (!category) return menuJsonError("Категория не найдена.", 404);
    }

    const dishes = await prisma.dish.findMany({
      where: {
        deletedAt: null,
        category: { venueId, deletedAt: null },
        ...(categoryId ? { categoryId } : {}),
        ...(stopOnly ? { inStopList: true } : {}),
      },
      select: {
        id: true,
        categoryId: true,
        name: true,
        description: true,
        imageUrl: true,
        imageKey: true,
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
        category: { select: { name: true } },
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
    });

    const filtered = query
      ? dishes.filter((dish) =>
          normalizeMenuSearch(`${dish.name} ${dish.description ?? ""}`).includes(query),
        )
      : dishes;
    return Response.json({ data: filtered }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return menuRouteError(error, "Не удалось загрузить блюда.");
  }
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  if (!hasTrustedOrigin(request)) return menuJsonError("Недоверенный источник запроса.", 403);

  try {
    const { venueId } = await context.params;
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
      return invalidPriceResponse(error);
    }
    if (
      parsed.data.image.action === "set" &&
      !isOwnedDishImageKey(venueId, parsed.data.image.key)
    ) {
      return menuJsonError("Выберите фото, загруженное для этого заведения.", 400);
    }

    const dish = await prisma.$transaction(
      async (tx) => {
        await assertMenuWritable(venueId, user, tx);
        const category = await tx.category.findFirst({
          where: { id: parsed.data.categoryId, venueId, deletedAt: null },
          select: { id: true },
        });
        if (!category) throw new Error("MENU_CATEGORY_NOT_FOUND");
        const lastDish = await tx.dish.findFirst({
          where: { categoryId: category.id, deletedAt: null },
          orderBy: { sortOrder: "desc" },
          select: { sortOrder: true },
        });
        const imageKey = parsed.data.image.action === "set" ? parsed.data.image.key : null;
        if (imageKey) await assertDishImageAttachable(tx, imageKey);
        const created = await tx.dish.create({
          data: {
            categoryId: category.id,
            ...data.fields,
            imageKey,
            imageUrl: imageKey ? getPublicUrl(imageKey) : null,
            sortOrder: (lastDish?.sortOrder ?? -10) + 10,
            variants: data.variants.length ? { create: data.variants } : undefined,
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
          "MENU_DISH_CREATED",
          "Dish",
          created.id,
          {
            venueId,
            variantCount: data.variants.length,
            hasPrice: parsed.data.priceMode !== "none",
          },
          tx,
        );
        return created;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );

    revalidatePublicMenu(grant.venue.slug);
    return Response.json({ data: dish }, { status: 201 });
  } catch (error) {
    if (error instanceof RetiredDishImageError) {
      return menuJsonError("Фото уже удалено. Загрузите его снова.", 409);
    }
    if (error instanceof Error && error.message === "MENU_CATEGORY_NOT_FOUND") {
      return menuJsonError("Категория не найдена в этом заведении.", 404);
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      console.error("[menu] create dish failed", error);
    }
    return menuRouteError(error, "Не удалось создать блюдо.");
  }
}
