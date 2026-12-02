import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import sharp from "sharp";

import {
  assertImageDimensions,
  createImageProcessingGate,
  IMAGE_PRESETS,
  isImagePreset,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_DIMENSION,
  processImage,
} from "./images";

test("reject invalid dimensions and pictures that exceed the pixel budget", () => {
  assert.doesNotThrow(() => assertImageDimensions({ width: 6000, height: 4000 }, 24_000_000));
  assert.throws(() => assertImageDimensions({ width: 6001, height: 4000 }, 24_000_000), {
    code: "IMAGE_TOO_LARGE",
  });
  assert.throws(() => assertImageDimensions({ width: 0, height: 1 }, 24_000_000), {
    code: "UNSUPPORTED_IMAGE",
  });
  assert.equal(isImagePreset("dish"), true);
  assert.equal(isImagePreset("constructor"), false);
});

test("image processing gate rejects overload and frees its slot after failure", async () => {
  const run = createImageProcessingGate(1);
  const blocked = Promise.withResolvers<void>();
  const first = run(() => blocked.promise);
  await assert.rejects(
    run(async () => null),
    { code: "PROCESSOR_BUSY", status: 503 },
  );
  blocked.reject(new Error("decoder failed"));
  await assert.rejects(first, /decoder failed/);
  assert.equal(await run(async () => 42), 42);
});

test("valid images still become WebP at the expected 1:1 square ratio", async () => {
  const png = await sharp({ create: { width: 80, height: 60, channels: 3, background: "red" } })
    .png()
    .toBuffer();
  const result = await processImage(png, "dish");
  assert.equal(result.contentType, "image/webp");
  assert.deepEqual([result.width, result.height], [60, 60]);
});

test("libheif decodes a synthetic 16x12 HEIC photo to WebP", async () => {
  // Generated with Pillow + pillow-heif from a solid RGB rectangle.
  const base64 = await readFile(
    new URL("../../tests/fixtures/solid-16x12.heic.b64", import.meta.url),
    "utf8",
  );
  const result = await processImage(Buffer.from(base64, "base64"), "dish");
  assert.equal(result.contentType, "image/webp");
  assert.deepEqual([result.width, result.height], [12, 12]);
});

test("header preset crops to its ratio and rejects sources that are too small", async () => {
  const wide = await sharp({
    create: { width: 2400, height: 1200, channels: 3, background: "blue" },
  })
    .png()
    .toBuffer();
  const main = await processImage(wide, "header");
  assert.equal(main.width / main.height, 4 / 5);
  assert.ok(main.width <= MAX_IMAGE_DIMENSION && main.height <= MAX_IMAGE_DIMENSION);

  const tiny = await sharp({ create: { width: 300, height: 300, channels: 3, background: "red" } })
    .png()
    .toBuffer();
  await assert.rejects(processImage(tiny, "header"), { code: "IMAGE_TOO_SMALL", status: 422 });
});

test("all presets stay within the 1200×1200 limit", () => {
  for (const [name, preset] of Object.entries(IMAGE_PRESETS)) {
    assert.ok(
      preset.width <= MAX_IMAGE_DIMENSION && preset.height <= MAX_IMAGE_DIMENSION,
      `${name}: ${preset.width}×${preset.height}`,
    );
  }
});

test("dish output never exceeds 2 MB even for noisy RGBA input", async () => {
  const input = randomBytes(1200 * 1200 * 4);
  const result = await processImage(
    await sharp(input, { raw: { width: 1200, height: 1200, channels: 4 } })
      .png()
      .toBuffer(),
    "dish",
  );
  assert.deepEqual([result.width, result.height], [1200, 1200]);
  assert.ok(result.bytes <= MAX_IMAGE_BYTES, `${result.bytes} bytes`);
});

test("logo keeps its ratio and transparency; icons are capped at 50x50", async () => {
  const logo = await sharp({
    create: { width: 2000, height: 400, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .png()
    .toBuffer();
  const processedLogo = await processImage(logo, "logo");
  assert.deepEqual([processedLogo.width, processedLogo.height], [1024, 205]);
  const alpha = await sharp(processedLogo.buffer).metadata();
  assert.equal(alpha.hasAlpha, true);

  const bigIcon = await sharp({
    create: { width: 400, height: 300, channels: 4, background: { r: 200, g: 80, b: 0, alpha: 1 } },
  })
    .png()
    .toBuffer();
  const icon = await processImage(bigIcon, "icon");
  assert.deepEqual([icon.width, icon.height], [50, 50]);
  const small = await sharp({ create: { width: 24, height: 24, channels: 3, background: "green" } })
    .png()
    .toBuffer();
  const smallIcon = await processImage(small, "icon");
  assert.ok(smallIcon.width <= 50 && smallIcon.height <= 50);
});
