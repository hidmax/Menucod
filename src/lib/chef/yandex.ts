/**
 * Работа с публичными ресурсами Яндекс.Диска без OAuth.
 *
 * Публичная папка (или файл) доступна по ссылке вида disk.yandex.ru/d/….
 * Мы не скачиваем файлы — берём готовые ссылки на превью из ответа
 * GET /v1/disk/public/resources?public_key=…&preview_size=XXXL и открываем
 * их напрямую в браузере шефа. Превью живут около 30 дней (max-age=2592000).
 */

import { MAX_IMAGE_BYTES } from "@/lib/image-limits";

const YANDEX_API = "https://cloud-api.yandex.net/v1/disk/public/resources";

/** Готовое фото из Яндекса: не больше 2 МБ (размеры проверяются в photos.ts). */
export const MAX_PHOTO_BYTES = MAX_IMAGE_BYTES;

/** Время на один сетевой запрос к Яндекс.Диску (метаданные или файл). */
const YANDEX_TIMEOUT_MS = 30_000;

const IMAGE_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/heic",
  "image/heif",
  "image/gif",
  "image/bmp",
]);

const MAX_ITEMS = 1000;

export type YandexFile = {
  name: string;
  path: string;
  mimeType: string;
  size: number;
  /** Ссылка на превью, готовая для <img>. */
  preview: string;
};

export class YandexDiskError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "YandexDiskError";
    this.status = status;
  }
}

type Resource = {
  type?: "dir" | "file";
  name?: string;
  path?: string;
  mime_type?: string;
  size?: number;
  preview?: string;
  _embedded?: {
    items?: Resource[];
    total?: number;
    limit?: number;
    offset?: number;
  };
};

function isImageWithPreview(resource: Resource): boolean {
  return resource.type === "file" && IMAGE_MIME.has(resource.mime_type ?? "") && !!resource.preview;
}

function toFile(resource: Resource): YandexFile {
  return {
    name: resource.name ?? "photo",
    path: resource.path ?? "/",
    mimeType: resource.mime_type ?? "image/jpeg",
    size: resource.size ?? 0,
    preview: resource.preview ?? "",
  };
}

/** Ссылки на скачивание Яндекс отдаёт на своих хостах; чужие не принимаем. */
function isTrustedYandexDownloadHost(hostname: string): boolean {
  return (
    hostname === "downloader.disk.yandex.ru" ||
    hostname.endsWith(".disk.yandex.ru") ||
    hostname.endsWith(".yandex.net")
  );
}

async function fetchMeta(publicUrl: string, offset: number): Promise<Resource> {
  const url = new URL(YANDEX_API);
  url.searchParams.set("public_key", publicUrl);
  url.searchParams.set("limit", "200");
  url.searchParams.set("offset", String(offset));
  url.searchParams.set("sort", "name");
  url.searchParams.set("preview_size", "XXXL");

  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(YANDEX_TIMEOUT_MS),
  });
  if (!response.ok) {
    if (response.status === 404) {
      throw new YandexDiskError(
        "По этой ссылке ничего не найдено. Проверьте, что папка опубликована и открыта по ссылке.",
        404,
      );
    }
    throw new YandexDiskError("Не удалось получить список файлов с Яндекс.Диска.", 502);
  }

  return (await response.json()) as Resource;
}

/**
 * Список изображений (с превью) из публичной папки или одного файла по ссылке.
 * Папки и файлы без превью пропускаются; лимит — MAX_ITEMS.
 */
export async function listPublicImages(publicUrl: string): Promise<YandexFile[]> {
  const root = await fetchMeta(publicUrl, 0);

  if (root.type === "file") {
    return isImageWithPreview(root) ? [toFile(root)] : [];
  }

  if (root.type !== "dir" || !root._embedded) {
    throw new YandexDiskError("По ссылке не найдена папка с изображениями.", 400);
  }

  const total = root._embedded.total ?? 0;
  const limit = root._embedded.limit ?? 200;
  const items = [...(root._embedded.items ?? [])];
  const max = Math.min(total, MAX_ITEMS);

  for (let offset = limit; offset < max; offset += limit) {
    const page = await fetchMeta(publicUrl, offset);
    items.push(...(page._embedded?.items ?? []));
  }

  return items.filter(isImageWithPreview).map(toFile).slice(0, MAX_ITEMS);
}

/**
 * Скачивает оригинал файла из публичной папки. `path` — путь относительно корня папки.
 * Тело читается потоково с жёстким лимитом `maxBytes`; ссылка на скачивание должна
 * вести на хост Яндекса. Файл больше лимита отсекается до полного скачивания в память.
 */
export async function downloadPublicFile(
  publicUrl: string,
  path: string,
  maxBytes: number = MAX_PHOTO_BYTES,
): Promise<Buffer> {
  const metaUrl = new URL(`${YANDEX_API}/download`);
  metaUrl.searchParams.set("public_key", publicUrl);
  // Для ссылки на один файл path равен "/" и его указывать не нужно.
  if (path && path !== "/") {
    metaUrl.searchParams.set("path", path);
  }

  const metaResponse = await fetch(metaUrl, {
    cache: "no-store",
    signal: AbortSignal.timeout(YANDEX_TIMEOUT_MS),
  });
  if (!metaResponse.ok) {
    throw new YandexDiskError("Не удалось получить ссылку на скачивание файла.", 502);
  }

  const meta = (await metaResponse.json()) as { href?: string };
  if (!meta.href) {
    throw new YandexDiskError("Не удалось получить ссылку на скачивание файла.", 502);
  }

  let hrefUrl: URL;
  try {
    hrefUrl = new URL(meta.href);
  } catch {
    throw new YandexDiskError("Некорректная ссылка на скачивание файла.", 502);
  }
  if (!isTrustedYandexDownloadHost(hrefUrl.hostname)) {
    throw new YandexDiskError("Ссылка на скачивание ведёт на недоверенный хост.", 502);
  }

  const fileResponse = await fetch(meta.href, {
    cache: "no-store",
    signal: AbortSignal.timeout(YANDEX_TIMEOUT_MS),
  });
  if (!fileResponse.ok) {
    throw new YandexDiskError("Не удалось скачать файл с Яндекс.Диска.", 502);
  }

  const contentLength = Number(fileResponse.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new YandexDiskError("Файл слишком большой для переноса фото.", 413);
  }

  const reader = fileResponse.body?.getReader();
  if (!reader) {
    throw new YandexDiskError("Не удалось прочитать файл с Яндекс.Диска.", 502);
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        void reader.cancel().catch(() => {});
        throw new YandexDiskError("Файл слишком большой для переноса фото.", 413);
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof YandexDiskError) throw error;
    throw new YandexDiskError("Не удалось скачать файл с Яндекс.Диска.", 502);
  }

  return Buffer.concat(chunks, totalBytes);
}
