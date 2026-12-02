import { randomUUID } from "node:crypto";

import { processImage, type ImagePreset, type ProcessedImage } from "./images";
import { uploadObject } from "./s3";

export type UploadVenueImageInput = {
  venueId: string;
  preset: ImagePreset;
  buffer: Buffer;
};

export type UploadedVenueImage = ProcessedImage & {
  key: string;
  url: string;
};

const SAFE_ID = /^[A-Za-z0-9_-]{1,40}$/;

/**
 * Полный пайплайн: проверка → EXIF-поворот → кроп 4:3 (или 16:9/1:1) → WebP → S3.
 * В БД сохраняются `url` (для отображения) и `key` (для удаления/замены).
 */
export async function uploadVenueImage({
  venueId,
  preset,
  buffer,
}: UploadVenueImageInput): Promise<UploadedVenueImage> {
  if (!SAFE_ID.test(venueId)) {
    throw new Error("Некорректный venueId.");
  }

  const processed = await processImage(buffer, preset);
  const key = `venues/${venueId}/${preset}/${randomUUID()}.webp`;
  const { url } = await uploadObject({
    key,
    body: processed.buffer,
    contentType: processed.contentType,
  });

  return { ...processed, key, url };
}
