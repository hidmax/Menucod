import { randomUUID } from "node:crypto";

import { prisma } from "@/lib/prisma";
import { uploadObject } from "@/lib/s3";

import { downloadPublicFile } from "./yandex";

/** «Уже оптимизированное» фото: больше этого не копируем как есть. */
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

function isWebP(buffer: Buffer): boolean {
  return (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  );
}

export type AttachPhotosResult = {
  attached: number;
  skipped: number;
};

/**
 * Скачивает оригиналы фото из Яндекс.Диска, дешёво проверяет формат/размер и
 * копирует готовые WebP в S3 напрямую (без sharp — сервер не тратит CPU).
 * Не-WebP или слишком большие файлы пропускаются (их владелец загрузит вручную).
 * `itemToDishId` — соответствие id блюда формы → id созданного Dish.
 */
export async function attachPhotosFromYandex(
  collectionId: string,
  sourceUrl: string,
  venueId: string,
  itemToDishId: Map<string, string>,
): Promise<AttachPhotosResult> {
  const items = await prisma.chefItem.findMany({
    where: { collectionId, name: { not: "" } },
    select: { id: true, sourcePath: true },
  });

  let attached = 0;
  let skipped = 0;

  for (const item of items) {
    const dishId = itemToDishId.get(item.id);
    if (!dishId || !item.sourcePath) {
      skipped++;
      continue;
    }

    try {
      const bytes = await downloadPublicFile(sourceUrl, item.sourcePath);
      if (!isWebP(bytes) || bytes.length > MAX_PHOTO_BYTES) {
        skipped++;
        continue;
      }

      const key = `venues/${venueId}/dish/${randomUUID()}.webp`;
      const { url } = await uploadObject({ key, body: bytes, contentType: "image/webp" });
      await prisma.dish.update({
        where: { id: dishId },
        data: { imageUrl: url, imageKey: key },
      });
      attached++;
    } catch (error) {
      skipped++;
      console.error("[chef:photos] failed to attach photo", { itemId: item.id, error });
    }
  }

  return { attached, skipped };
}
