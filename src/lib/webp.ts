import { MAX_IMAGE_BYTES, MAX_IMAGE_DIMENSION } from "./image-limits";

export type WebPDimensions = { width: number; height: number };

/**
 * Читает размеры WebP из RIFF-заголовка, не декодируя пиксели.
 * Поддерживает VP8 (lossy), VP8L (lossless) и VP8X (extended/animated).
 * Возвращает null для повреждённого или не-WebP файла.
 */
export function readWebPDimensions(buffer: Buffer): WebPDimensions | null {
  if (buffer.length < 30) return null;
  if (buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WEBP") {
    return null;
  }

  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const chunk = buffer.toString("ascii", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + size;
    if (dataEnd > buffer.length) return null;

    if (chunk === "VP8 ") {
      // 3 байта frame tag, 3 байта start code, затем 14-битные ширина и высота.
      if (size < 10) return null;
      if (
        buffer[dataStart + 3] !== 0x9d ||
        buffer[dataStart + 4] !== 0x01 ||
        buffer[dataStart + 5] !== 0x2a
      ) {
        return null;
      }
      const width = buffer.readUInt16LE(dataStart + 6) & 0x3fff;
      const height = buffer.readUInt16LE(dataStart + 8) & 0x3fff;
      return width > 0 && height > 0 ? { width, height } : null;
    }

    if (chunk === "VP8L") {
      // 0x2f, затем 14 бит (width-1), 14 бит (height-1), alpha и версия.
      if (size < 5 || buffer[dataStart] !== 0x2f) return null;
      const bits = buffer.readUInt32LE(dataStart + 1);
      return {
        width: (bits & 0x3fff) + 1,
        height: ((bits >> 14) & 0x3fff) + 1,
      };
    }

    if (chunk === "VP8X") {
      // 1 байт флагов, 3 зарезервированных, 3 байта ширины-1, 3 байта высоты-1.
      if (size < 10) return null;
      return {
        width: buffer.readUIntLE(dataStart + 4, 3) + 1,
        height: buffer.readUIntLE(dataStart + 7, 3) + 1,
      };
    }

    offset = dataEnd + (size % 2);
  }

  return null;
}

/** Готовый WebP проходит ли лимиты меню: ≤2 МБ и ≤1200 px по каждой стороне. */
export function fitsMenuPhotoLimits(buffer: Buffer): boolean {
  if (buffer.length > MAX_IMAGE_BYTES) return false;
  const dimensions = readWebPDimensions(buffer);
  return (
    dimensions !== null &&
    dimensions.width <= MAX_IMAGE_DIMENSION &&
    dimensions.height <= MAX_IMAGE_DIMENSION
  );
}
