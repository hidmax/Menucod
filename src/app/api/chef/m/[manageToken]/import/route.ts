import { z } from "zod";

import { yandexPublicUrlSchema } from "@/lib/chef/validation";
import { listPublicImages, YandexDiskError } from "@/lib/chef/yandex";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/security/json-body";
import { hasTrustedOrigin } from "@/lib/security/origin";

type RouteContext = { params: Promise<{ manageToken: string }> };

const noStore = { "Cache-Control": "private, no-store" };

function jsonError(message: string, status: number): Response {
  return Response.json({ error: message }, { status, headers: noStore });
}

const importSchema = z.object({
  publicUrl: yandexPublicUrlSchema,
});

/** Добавить фотографии из папки Яндекс.Диска в форму. */
export async function POST(request: Request, context: RouteContext): Promise<Response> {
  const { manageToken } = await context.params;

  if (!hasTrustedOrigin(request)) {
    return jsonError("Недоверенный источник запроса.", 403);
  }

  const importLimit = await checkRateLimit(`chef:import:${manageToken}`, 20, 60 * 60 * 1000);
  if (!importLimit.allowed) {
    return Response.json(
      { error: "Слишком много импортов. Подождите немного." },
      {
        status: 429,
        headers: { ...noStore, "Retry-After": String(importLimit.retryAfterSeconds) },
      },
    );
  }

  try {
    const body = await readJsonBody(request);
    if (!body.ok) return jsonError(body.error, body.status);

    const parsed = importSchema.safeParse(body.value);
    if (!parsed.success) {
      return jsonError(parsed.error.issues[0]?.message ?? "Проверьте ссылку.", 400);
    }

    const collection = await prisma.chefCollection.findUnique({
      where: { manageToken },
      select: {
        id: true,
        items: { orderBy: { sortOrder: "desc" }, take: 1, select: { sortOrder: true } },
      },
    });
    if (!collection) return jsonError("Ссылка управления не найдена.", 404);

    let files;
    try {
      files = await listPublicImages(parsed.data.publicUrl);
    } catch (error) {
      if (error instanceof YandexDiskError) return jsonError(error.message, error.status);
      console.error("[chef] import list failed", error);
      return jsonError("Не удалось получить список файлов с Яндекс.Диска.", 502);
    }

    if (files.length === 0) {
      return jsonError("В папке нет изображений (JPG, PNG, WebP, HEIC и т.п.).", 400);
    }

    const lastSortOrder = collection.items[0]?.sortOrder ?? -10;
    await prisma.$transaction(async (tx) => {
      await tx.chefItem.createMany({
        data: files.map((file, index) => ({
          collectionId: collection.id,
          imageUrl: file.preview,
          sourcePath: file.path,
          sortOrder: lastSortOrder + (index + 1) * 10,
        })),
      });
    });

    return Response.json({ data: { added: files.length } }, { headers: noStore });
  } catch (error) {
    console.error("[chef] import failed", error);
    return jsonError("Не удалось добавить фотографии.", 500);
  }
}
