import { generateToken } from "@/lib/chef/share";
import { chefCreateSchema } from "@/lib/chef/validation";
import { listPublicImages, YandexDiskError } from "@/lib/chef/yandex";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { extractRequestMeta } from "@/lib/request-meta";
import { readJsonBody } from "@/lib/security/json-body";
import { hasTrustedOrigin } from "@/lib/security/origin";

const noStore = { "Cache-Control": "private, no-store" };

function jsonError(
  message: string,
  status: number,
  fieldErrors?: Record<string, string[]>,
): Response {
  return Response.json(
    { error: message, ...(fieldErrors ? { fieldErrors } : {}) },
    { status, headers: noStore },
  );
}

/**
 * POST /api/chef — создать «Форму заполнения меню».
 * Отдельный инструмент без входа: принимает название и ссылку на папку
 * Яндекс.Диска, добавляет фото (по ссылкам, без скачивания) и возвращает
 * ссылку для шефа и ссылку управления.
 */
export async function POST(request: Request): Promise<Response> {
  if (!hasTrustedOrigin(request)) {
    return jsonError("Недоверенный источник запроса.", 403);
  }

  const meta = extractRequestMeta(request.headers);
  if (meta.ip) {
    const limit = await checkRateLimit(`chef:create:ip:${meta.ip}`, 20, 60 * 60 * 1000);
    if (!limit.allowed) {
      return Response.json(
        { error: "Слишком много форм. Попробуйте позже." },
        { status: 429, headers: { ...noStore, "Retry-After": String(limit.retryAfterSeconds) } },
      );
    }
  }

  try {
    const body = await readJsonBody(request);
    if (!body.ok) return jsonError(body.error, body.status);

    const parsed = chefCreateSchema.safeParse(body.value);
    if (!parsed.success) {
      return jsonError(
        "Проверьте название и ссылку.",
        400,
        parsed.error.flatten().fieldErrors as Record<string, string[]>,
      );
    }

    const { name, publicUrl, venueId } = parsed.data;

    if (venueId) {
      const venue = await prisma.venue.findFirst({
        where: { id: venueId, deletedAt: null },
        select: { id: true },
      });
      if (!venue) return jsonError("Заведение не найдено.", 404);
    }

    let files;
    try {
      files = await listPublicImages(publicUrl);
    } catch (error) {
      if (error instanceof YandexDiskError) return jsonError(error.message, error.status);
      console.error("[chef] list failed", error);
      return jsonError("Не удалось получить список файлов с Яндекс.Диска.", 502);
    }

    if (files.length === 0) {
      return jsonError("В папке нет изображений (JPG, PNG, WebP, HEIC и т.п.).", 400);
    }

    const shareToken = generateToken();
    const manageToken = generateToken();

    const collection = await prisma.$transaction(async (tx) => {
      const created = await tx.chefCollection.create({
        data: { name, shareToken, manageToken, sourceUrl: publicUrl, venueId: venueId ?? null },
        select: { id: true, name: true },
      });
      await tx.chefItem.createMany({
        data: files.map((file, index) => ({
          collectionId: created.id,
          imageUrl: file.preview,
          sourcePath: file.path,
          sortOrder: index * 10,
        })),
      });
      return created;
    });

    return Response.json(
      {
        data: {
          id: collection.id,
          name: collection.name,
          added: files.length,
          shareToken,
          manageToken,
        },
      },
      { status: 201, headers: noStore },
    );
  } catch (error) {
    console.error("[chef] create failed", error);
    return jsonError("Не удалось создать форму.", 500);
  }
}
