import sharp, { type Metadata } from "sharp";

import { MAX_IMAGE_BYTES, MAX_IMAGE_DIMENSION, MAX_UPLOAD_BYTES } from "./image-limits";

export { MAX_IMAGE_BYTES, MAX_IMAGE_DIMENSION, MAX_UPLOAD_BYTES } from "./image-limits";

const MAX_INPUT_PIXELS = 50_000_000;
const MAX_HEIC_PIXELS = 24_000_000;

/**
 * Пресеты обработки.
 * - dish - квадрат 1:1: неквадратное фото обрезается по центру вдоль длинной стороны;
 * - header — главный баннер 4:5, показывается на 60% высоты экрана;
 * - logo — логотип с прозрачным фоном: вписывается без обрезки и без полей;
 * - icon — иконка раздела меню, не больше 50×50 px.
 * Все пресеты укладываются в MAX_IMAGE_DIMENSION по каждой стороне.
 * minWidth/minHeight отсекают слишком маленькие исходники до обрезки.
 */
export type ImagePresetConfig = {
  readonly width: number;
  readonly height: number;
  readonly fit: "cover" | "contain" | "inside";
  readonly minWidth?: number;
  readonly minHeight?: number;
  readonly background?: { r: number; g: number; b: number; alpha: number };
};

export const IMAGE_PRESETS = {
  dish: { width: MAX_IMAGE_DIMENSION, height: MAX_IMAGE_DIMENSION, fit: "cover" },
  header: { width: 960, height: 1200, fit: "cover", minWidth: 540, minHeight: 675 },
  logo: { width: 1024, height: 512, fit: "inside", minWidth: 120, minHeight: 40 },
  icon: {
    width: 50,
    height: 50,
    fit: "contain",
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  },
} as const satisfies Record<string, ImagePresetConfig>;

export type ImagePreset = keyof typeof IMAGE_PRESETS;

export function isImagePreset(value: string): value is ImagePreset {
  return Object.hasOwn(IMAGE_PRESETS, value);
}

export type ImageErrorCode =
  | "EMPTY_FILE"
  | "FILE_TOO_LARGE"
  | "HEIC_DECODE_FAILED"
  | "UNSUPPORTED_IMAGE"
  | "IMAGE_TOO_LARGE"
  | "IMAGE_TOO_SMALL"
  | "PROCESSOR_BUSY";

export class ImageError extends Error {
  readonly code: ImageErrorCode;
  readonly status: number;

  constructor(code: ImageErrorCode, message: string, status = 422) {
    super(message);
    this.name = "ImageError";
    this.code = code;
    this.status = status;
  }
}

export type ProcessedImage = {
  buffer: Buffer;
  width: number;
  height: number;
  contentType: "image/webp";
  bytes: number;
};

/**
 * iPhone отдаёт HEIC. Prebuilt-сборка sharp не содержит HEVC-декодер,
 * поэтому libheif (WASM) читает контейнер и возвращает RGBA после проверки размеров.
 */
function looksLikeHeic(buffer: Buffer): boolean {
  if (buffer.length < 12) return false;
  if (buffer.toString("ascii", 4, 8) !== "ftyp") return false;

  const end = Math.min(buffer.length, buffer.readUInt32BE(0), 512);
  const brands = [buffer.toString("ascii", 8, 12)];
  for (let offset = 16; offset + 4 <= end; offset += 4) {
    brands.push(buffer.toString("ascii", offset, offset + 4));
  }
  if (brands.some((brand) => /^hei[cmxsv]$|^hev[cxms]$/.test(brand))) return true;
  if (brands.includes("avif") || brands.includes("avis")) return false;
  return brands.includes("mif1") || brands.includes("msf1");
}

type Dimensions = { width: number; height: number };

export function assertImageDimensions({ width, height }: Dimensions, maxPixels: number) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) {
    throw new ImageError("UNSUPPORTED_IMAGE", "Не удалось определить размер изображения.", 415);
  }
  if (width > Math.floor(maxPixels / height)) {
    throw new ImageError("IMAGE_TOO_LARGE", "Слишком большое разрешение изображения.", 413);
  }
}

async function openHeic(buffer: Buffer) {
  const { default: libheif } = await import("libheif-js/wasm-bundle.js");
  await libheif.ready;
  const context = libheif.heif_context_alloc();
  try {
    const pointer = context?.$$?.ptr;
    if (!context || !pointer) throw new Error("No bounded HEIF context");
    // The pinned WASM binding exposes this C function with a raw numeric pointer.
    // It limits coded image area inside libheif, including before a crop/rotation.
    libheif.heif_context_set_maximum_image_size_limit(
      pointer,
      Math.ceil(Math.sqrt(MAX_HEIC_PIXELS)),
    );
    const status = libheif.heif_context_read_from_memory(context, buffer);
    if (status.code !== libheif.heif_error_code.heif_error_Ok) throw new Error("Invalid HEIF");
    const handle = libheif.heif_js_context_get_primary_image_handle(context);
    if (!handle || handle.code) throw new Error("No HEIF image");
    try {
      const width = libheif.heif_image_handle_get_width(handle);
      const height = libheif.heif_image_handle_get_height(handle);
      assertImageDimensions({ width, height }, MAX_HEIC_PIXELS);
      const decoded = await libheif.heif_js_decode_image2(
        handle,
        libheif.heif_colorspace.heif_colorspace_RGB,
        libheif.heif_chroma.heif_chroma_interleaved_RGBA,
      );
      if (!decoded || !("image" in decoded)) {
        if (decoded?.subcode === libheif.heif_suberror_Security_limit_exceeded) {
          throw new ImageError("IMAGE_TOO_LARGE", "Слишком большое разрешение изображения.", 413);
        }
        throw new Error("HEIF decode failed");
      }
      try {
        const plane = decoded.channels.find(
          ({ id }) => id === libheif.heif_channel.heif_channel_interleaved,
        );
        const rowBytes = width * 4;
        if (
          !plane ||
          plane.width !== width ||
          plane.height !== height ||
          plane.stride < rowBytes ||
          plane.data.length < plane.stride * (height - 1) + rowBytes
        ) {
          throw new Error("Invalid HEIF pixel data");
        }
        const pixels = Buffer.allocUnsafe(rowBytes * height);
        for (let row = 0; row < height; row++) {
          pixels.set(
            plane.data.subarray(row * plane.stride, row * plane.stride + rowBytes),
            row * rowBytes,
          );
        }
        return sharp(pixels, {
          raw: { width, height, channels: 4 },
          limitInputPixels: MAX_HEIC_PIXELS,
        });
      } finally {
        libheif.heif_image_release(decoded.image);
      }
    } finally {
      libheif.heif_image_handle_release(handle);
    }
  } catch (error) {
    if (error instanceof ImageError) throw error;
    throw new ImageError(
      "HEIC_DECODE_FAILED",
      "Не удалось прочитать HEIC-фото. Попробуйте сохранить его как JPEG.",
      415,
    );
  } finally {
    if (context) libheif.heif_context_free(context);
  }
}

export function createImageProcessingGate(limit: number) {
  let running = 0;
  return async function run<T>(work: () => Promise<T>): Promise<T> {
    if (running >= limit) {
      throw new ImageError("PROCESSOR_BUSY", "Обработка фото занята. Попробуйте чуть позже.", 503);
    }
    running++;
    try {
      return await work();
    } finally {
      running--;
    }
  };
}

const runImageProcessing = createImageProcessingGate(2);

/**
 * Пробуем кодировать от лучшего качества к худшему, пока готовый файл
 * не уложится в MAX_IMAGE_BYTES. Для обычных фото срабатывает первая попытка.
 */
const WEBP_QUALITY_STEPS = [82, 72, 62, 52, 42, 32, 24] as const;

type EncodedImage = {
  data: Buffer;
  info: { width: number; height: number };
};

function orientedDimensions(meta: Metadata): Dimensions {
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  const swap =
    typeof meta.orientation === "number" && meta.orientation >= 5 && meta.orientation <= 8;
  return swap ? { width: height, height: width } : { width, height };
}

/**
 * Подбирает размер результата так, чтобы получить нужную пропорцию,
 * но не растягивать маленькие исходники.
 */
function getTargetSize(config: ImagePresetConfig, source: Dimensions): Dimensions {
  if (config.fit === "inside") {
    const scale = Math.min(1, config.width / source.width, config.height / source.height);
    return {
      width: Math.max(1, Math.round(source.width * scale)),
      height: Math.max(1, Math.round(source.height * scale)),
    };
  }

  if (config.fit === "contain") {
    const size = Math.max(
      1,
      Math.min(config.width, config.height, Math.max(source.width, source.height)),
    );
    return { width: size, height: size };
  }

  const ratio = config.width / config.height;
  let width = Math.min(config.width, source.width);
  let height = Math.round(width / ratio);

  if (height > source.height) {
    height = Math.min(config.height, source.height);
    width = Math.round(height * ratio);
  }

  return { width: Math.max(1, width), height: Math.max(1, height) };
}

export async function processImage(input: Buffer, preset: ImagePreset): Promise<ProcessedImage> {
  if (input.length === 0) {
    throw new ImageError("EMPTY_FILE", "Файл пустой.", 400);
  }

  if (input.length > MAX_UPLOAD_BYTES) {
    throw new ImageError("FILE_TOO_LARGE", "Файл больше 10 МБ.", 413);
  }

  return runImageProcessing(() => renderImage(input, preset));
}

async function renderImage(input: Buffer, preset: ImagePreset): Promise<ProcessedImage> {
  const config: ImagePresetConfig = IMAGE_PRESETS[preset];

  try {
    const isHeic = looksLikeHeic(input);
    const pipeline = isHeic
      ? await openHeic(input)
      : sharp(input, { failOn: "error", limitInputPixels: MAX_INPUT_PIXELS });

    const metadata = await pipeline.metadata();
    if (!isHeic && !["jpeg", "png", "webp", "heif"].includes(metadata.format ?? "")) {
      throw new ImageError("UNSUPPORTED_IMAGE", "Формат изображения не поддерживается.", 415);
    }
    const sourceSize = orientedDimensions(metadata);
    assertImageDimensions(
      sourceSize,
      metadata.compression === "hevc" ? MAX_HEIC_PIXELS : MAX_INPUT_PIXELS,
    );

    if (
      (config.minWidth && sourceSize.width < config.minWidth) ||
      (config.minHeight && sourceSize.height < config.minHeight)
    ) {
      throw new ImageError(
        "IMAGE_TOO_SMALL",
        `Изображение слишком маленькое: минимум ${config.minWidth ?? 1}×${config.minHeight ?? 1} px, загружено ${sourceSize.width}×${sourceSize.height} px.`,
        422,
      );
    }

    const target = getTargetSize(config, sourceSize);

    const resized = pipeline
      .rotate() // автоповорот по EXIF
      .resize({
        width: target.width,
        height: target.height,
        fit: config.fit,
        position: config.fit === "cover" ? "attention" : "centre",
        background: config.background,
      });

    let encoded: EncodedImage | null = null;
    for (const quality of WEBP_QUALITY_STEPS) {
      encoded = await resized
        .clone()
        .webp({
          quality,
          effort: 4,
          alphaQuality: Math.min(quality, 80),
        })
        .toBuffer({ resolveWithObject: true });
      if (encoded.data.length <= MAX_IMAGE_BYTES) break;
    }

    if (!encoded || encoded.data.length > MAX_IMAGE_BYTES) {
      throw new ImageError(
        "IMAGE_TOO_LARGE",
        "Не удалось ужать изображение до 2 МБ. Попробуйте другое фото.",
        422,
      );
    }

    return {
      buffer: encoded.data,
      width: encoded.info.width,
      height: encoded.info.height,
      contentType: "image/webp",
      bytes: encoded.data.length,
    };
  } catch (error) {
    if (error instanceof ImageError) throw error;

    throw new ImageError(
      "UNSUPPORTED_IMAGE",
      "Файл повреждён или формат изображения не поддерживается.",
      415,
    );
  }
}
