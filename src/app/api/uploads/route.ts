import type { ImagePreset } from "@/lib/images";
import { ImageError, isImagePreset, MAX_UPLOAD_BYTES } from "@/lib/images";
import { logAuditSafe } from "@/lib/audit";
import { authErrorResponse, requireAuth } from "@/lib/auth/guards";
import { requireVenueSettingsAccess } from "@/lib/venues/access";
import {
  assertMenuWritable,
  menuMutationErrorResponse,
  requireMenuVenueAccess,
} from "@/lib/menu/access";
import { checkRateLimit } from "@/lib/rate-limit";
import { extractRequestMeta } from "@/lib/request-meta";
import { hasTrustedOrigin } from "@/lib/security/origin";
import { uploadVenueImage } from "@/lib/uploads";

const MAX_MULTIPART_BYTES = MAX_UPLOAD_BYTES + 1024 * 1024;

class PayloadTooLargeError extends Error {}

function jsonError(message: string, status: number): Response {
  return Response.json({ error: message }, { status });
}

async function readBodyWithLimit(request: Request, limit: number): Promise<Uint8Array> {
  if (!request.body) return new Uint8Array();

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;

    totalBytes += value.byteLength;
    if (totalBytes > limit) {
      void reader.cancel().catch(() => {});
      throw new PayloadTooLargeError();
    }
    chunks.push(value);
  }

  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

/**
 * POST /api/uploads
 * multipart/form-data:
 *   - file    — изображение (JPEG/PNG/WebP/AVIF/HEIC, до 10 МБ);
 *   - venueId — id заведения;
 *   - preset  — dish (1:1 1200×1200) | header (4:5 960×1200) |
 *               logo (PNG/WebP с прозрачным фоном) | icon (иконка раздела ≤50×50), по умолчанию dish.
 * Готовый WebP — не больше 2 МБ и 1200 px по каждой стороне.
 *
 * Требует активную сессию и доступ к заведению (`venue_access` либо владение
 * организацией). Чужой venueId блокируется до обработки изображения.
 */
export async function POST(request: Request): Promise<Response> {
  // Route Handlers do not inherit Server Actions' Origin check.
  if (!hasTrustedOrigin(request)) {
    return jsonError("Недоверенный источник запроса.", 403);
  }

  // 1. Аутентификация до чтения тела: анонимный клиент не может заставить
  // сервер разбирать multipart и декодировать изображение.
  let user;
  try {
    user = await requireAuth();
  } catch (error) {
    return authErrorResponse(error) ?? jsonError("Требуется вход в аккаунт.", 401);
  }

  const meta = extractRequestMeta(request.headers);
  const userLimit = await checkRateLimit(`upload:user:${user.id}`, 30, 10 * 60 * 1000);
  const ipLimit = meta.ip
    ? await checkRateLimit(`upload:ip:${meta.ip}`, 60, 10 * 60 * 1000)
    : { allowed: true, retryAfterSeconds: 0 };
  if (!userLimit.allowed || !ipLimit.allowed) {
    const retryAfter = Math.max(userLimit.retryAfterSeconds, ipLimit.retryAfterSeconds, 1);
    return Response.json(
      { error: "Слишком много загрузок. Попробуйте позже." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } },
    );
  }

  // Content-Length позволяет отклонить большие тела без чтения, но размер
  // дополнительно ограничивается при потоковом чтении, даже если заголовка нет.
  const contentLengthHeader = request.headers.get("content-length");
  const contentLength = contentLengthHeader === null ? null : Number(contentLengthHeader);
  if (
    contentLength !== null &&
    (!Number.isSafeInteger(contentLength) ||
      contentLength < 0 ||
      contentLength > MAX_MULTIPART_BYTES)
  ) {
    return jsonError("Файл больше 10 МБ.", 413);
  }

  let formData: FormData;
  try {
    const body = await readBodyWithLimit(request, MAX_MULTIPART_BYTES);
    const bodyBuffer = body.buffer.slice(
      body.byteOffset,
      body.byteOffset + body.byteLength,
    ) as ArrayBuffer;
    const boundedRequest = new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: bodyBuffer,
    });
    formData = await boundedRequest.formData();
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return jsonError("Файл больше 10 МБ.", 413);
    }
    return jsonError("Ожидается multipart/form-data.", 400);
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return jsonError("Поле file обязательно.", 400);
  }

  if (file.size === 0) {
    return jsonError("Файл пустой.", 400);
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return jsonError("Файл больше 10 МБ.", 413);
  }

  const venueId = formData.get("venueId");
  if (typeof venueId !== "string" || !venueId.trim()) {
    return jsonError("Не указан venueId.", 400);
  }

  const presetValue = formData.get("preset");
  if (presetValue !== null && (typeof presetValue !== "string" || !isImagePreset(presetValue))) {
    return jsonError("Недопустимый preset. Допустимо: dish, header, logo, icon.", 400);
  }
  const preset: ImagePreset =
    typeof presetValue === "string" && isImagePreset(presetValue) ? presetValue : "dish";

  // 2. Авторизация на уровне заведения. Владелец платформы проходит всегда,
  // владелец организации — как CLIENT_OWNER, остальные — по строке venue_access.
  try {
    if (preset === "dish" || preset === "icon") {
      await requireMenuVenueAccess(venueId, user);
      await assertMenuWritable(venueId, user);
    } else {
      // Баннеры и логотип — часть оформления, как и сохранение настроек.
      await requireVenueSettingsAccess(venueId, user);
    }
  } catch (error) {
    return (
      authErrorResponse(error) ??
      menuMutationErrorResponse(error) ??
      jsonError("Нет доступа к заведению.", 403)
    );
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await uploadVenueImage({ venueId, preset, buffer });

    await logAuditSafe(user.id, "IMAGE_UPLOADED", "Venue", venueId, {
      key: result.key,
      preset,
      width: result.width,
      height: result.height,
      bytes: result.bytes,
      contentType: result.contentType,
    });

    return Response.json(
      {
        data: {
          key: result.key,
          url: result.url,
          width: result.width,
          height: result.height,
          bytes: result.bytes,
          contentType: result.contentType,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof ImageError) {
      if (error.code === "PROCESSOR_BUSY") {
        return Response.json(
          { error: error.message },
          {
            status: 503,
            headers: { "Retry-After": "2" },
          },
        );
      }
      return jsonError(error.message, error.status);
    }

    console.error("[api/uploads] upload failed", error);
    return jsonError("Не удалось загрузить изображение в хранилище.", 502);
  }
}
