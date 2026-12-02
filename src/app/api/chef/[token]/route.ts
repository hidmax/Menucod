import { chefItemSelect } from "@/lib/chef/select";
import { chefItemSaveSchema, priceToKopecksOrNull } from "@/lib/chef/validation";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { extractRequestMeta } from "@/lib/request-meta";
import { readJsonBody } from "@/lib/security/json-body";
import { hasTrustedOrigin } from "@/lib/security/origin";

type RouteContext = { params: Promise<{ token: string }> };

const noStore = { "Cache-Control": "private, no-store" };

function jsonError(message: string, status: number): Response {
  return Response.json({ error: message }, { status, headers: noStore });
}

/** Публичный список фото формы для шефа (ссылка /c/[token]). Без входа. */
export async function GET(_request: Request, context: RouteContext): Promise<Response> {
  const { token } = await context.params;

  try {
    const collection = await prisma.chefCollection.findUnique({
      where: { shareToken: token },
      select: {
        id: true,
        name: true,
        convertedAt: true,
        items: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: chefItemSelect },
      },
    });

    if (!collection) return jsonError("Ссылка не найдена или срок её действия истёк.", 404);

    return Response.json(
      {
        data: {
          name: collection.name,
          converted: Boolean(collection.convertedAt),
          items: collection.items,
        },
      },
      { headers: noStore },
    );
  } catch (error) {
    console.error("[chef] load failed", error);
    return jsonError("Не удалось загрузить фотографии.", 500);
  }
}

/** Шеф сохраняет подпись к одной фотографии. Без входа, по секретному токену. */
export async function PATCH(request: Request, context: RouteContext): Promise<Response> {
  const { token } = await context.params;

  if (!hasTrustedOrigin(request)) {
    return jsonError("Недоверенный источник запроса.", 403);
  }

  const meta = extractRequestMeta(request.headers);
  const tokenLimit = await checkRateLimit(`chef:save:${token}`, 240, 60 * 1000);
  const ipLimit = meta.ip
    ? await checkRateLimit(`chef:save:ip:${meta.ip}`, 600, 60 * 1000)
    : { allowed: true, retryAfterSeconds: 0 };
  if (!tokenLimit.allowed || !ipLimit.allowed) {
    const retryAfter = Math.max(tokenLimit.retryAfterSeconds, ipLimit.retryAfterSeconds, 1);
    return Response.json(
      { error: "Слишком много сохранений. Подождите немного." },
      { status: 429, headers: { ...noStore, "Retry-After": String(retryAfter) } },
    );
  }

  try {
    const collection = await prisma.chefCollection.findUnique({
      where: { shareToken: token },
      select: { id: true, convertedAt: true },
    });
    if (!collection) return jsonError("Ссылка не найдена или срок её действия истёк.", 404);
    if (collection.convertedAt) {
      return jsonError("Форма уже преобразована в меню. Правки закрыты.", 409);
    }

    const body = await readJsonBody(request);
    if (!body.ok) return jsonError(body.error, body.status);

    const parsed = chefItemSaveSchema.safeParse(body.value);
    if (!parsed.success) {
      return jsonError("Проверьте данные.", 400);
    }

    let priceKopecks: number | null;
    let variants: {
      label: string;
      priceKopecks: number;
      weightValue: number | null;
      weightUnit: string | null;
    }[];
    try {
      priceKopecks = priceToKopecksOrNull(parsed.data.priceRubles);
      variants = parsed.data.variants.map((variant) => ({
        label: variant.label,
        priceKopecks: priceToKopecksOrNull(variant.priceRubles) ?? 0,
        weightValue: variant.weightValue,
        weightUnit: variant.weightUnit,
      }));
    } catch (priceError) {
      return jsonError(priceError instanceof Error ? priceError.message : "Проверьте цену.", 400);
    }

    const item = await prisma.chefItem.findFirst({
      where: { id: parsed.data.itemId, collectionId: collection.id },
      select: { id: true },
    });
    if (!item) return jsonError("Фотография не найдена.", 404);

    const name = parsed.data.name;
    const updated = await prisma.chefItem.update({
      where: { id: item.id },
      data: {
        name,
        category: parsed.data.category,
        description: parsed.data.description,
        composition: parsed.data.composition,
        priceKopecks,
        weightValue: parsed.data.weightValue,
        weightUnit: parsed.data.weightUnit,
        calories: parsed.data.calories,
        proteins: parsed.data.proteins,
        fats: parsed.data.fats,
        carbs: parsed.data.carbs,
        spiciness: parsed.data.spiciness,
        allergens: parsed.data.allergens,
        variants,
        filledAt: name ? new Date() : null,
      },
      select: chefItemSelect,
    });

    return Response.json({ data: updated }, { headers: noStore });
  } catch (error) {
    console.error("[chef] save failed", error);
    return jsonError("Не удалось сохранить подпись.", 500);
  }
}
