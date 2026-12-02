import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";

import { MAX_IMAGE_BYTES } from "./image-limits";
import { fitsMenuPhotoLimits, readWebPDimensions } from "./webp";

async function webp(
  width: number,
  height: number,
  options: { alpha?: boolean; lossless?: boolean } = {},
): Promise<Buffer> {
  const channels = options.alpha ? 4 : 3;
  const background = options.alpha ? { r: 20, g: 40, b: 60, alpha: 0.5 } : { r: 20, g: 40, b: 60 };
  return sharp({ create: { width, height, channels, background } })
    .webp({ quality: 82, lossless: options.lossless ?? false })
    .toBuffer();
}

test("reads VP8/VP8L/VP8X dimensions from the WebP header", async () => {
  assert.deepEqual(readWebPDimensions(await webp(1200, 800)), { width: 1200, height: 800 });
  assert.deepEqual(readWebPDimensions(await webp(640, 480, { alpha: true })), {
    width: 640,
    height: 480,
  });
  assert.deepEqual(readWebPDimensions(await webp(300, 200, { lossless: true })), {
    width: 300,
    height: 200,
  });
});

test("rejects non-WebP and truncated data", async () => {
  const jpeg = await sharp({ create: { width: 10, height: 10, channels: 3, background: "red" } })
    .jpeg()
    .toBuffer();
  assert.equal(readWebPDimensions(jpeg), null);
  assert.equal(readWebPDimensions(Buffer.from("RIFF")), null);

  const valid = await webp(100, 100);
  assert.equal(readWebPDimensions(valid.subarray(0, 20)), null);
});

test("menu photo limits: ≤1200 px per side and ≤2 MB", async () => {
  assert.equal(fitsMenuPhotoLimits(await webp(1200, 1200)), true);
  assert.equal(fitsMenuPhotoLimits(await webp(1201, 1200)), false);
  assert.equal(fitsMenuPhotoLimits(await webp(1200, 1201)), false);

  const valid = await webp(1200, 1200);
  const tooHeavy = Buffer.concat([valid, Buffer.alloc(MAX_IMAGE_BYTES)]);
  assert.equal(fitsMenuPhotoLimits(tooHeavy), false);
});
