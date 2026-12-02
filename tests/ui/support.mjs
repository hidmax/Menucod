import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";

import { chromium } from "playwright";
import sharp from "sharp";

export const ui = {
  baseUrl: process.env.UI_BASE_URL,
  email: process.env.UI_EMAIL,
  password: process.env.UI_PASSWORD,
  venueId: process.env.UI_VENUE_ID,
  venueSlug: process.env.UI_VENUE_SLUG,
  shotsDir: process.env.UI_SHOTS_DIR ?? path.join(process.cwd(), "test-results", "ui"),
};

export const skip = ui.baseUrl ? false : "Запускайте через `npm run ui` (поднимает стенд).";

const browserCandidates = [
  process.env.CHROME_PATH,
  process.env.PROGRAMFILES &&
    path.join(process.env.PROGRAMFILES, "Google", "Chrome", "Application", "chrome.exe"),
  process.env["PROGRAMFILES(X86)"] &&
    path.join(process.env["PROGRAMFILES(X86)"], "Microsoft", "Edge", "Application", "msedge.exe"),
  chromium.executablePath(),
].filter(Boolean);

export function launchBrowser() {
  const executablePath = browserCandidates.find(existsSync);
  return chromium.launch({ headless: true, executablePath });
}

/** Открывает страницу, входит в кабинет и собирает ошибки JS в консоли. */
export async function openAdmin(browser, viewport) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(`PAGEERR ${error.message.slice(0, 160)}`));
  page.on("console", (message) => {
    if (message.type() === "error" && !/Failed to load resource/.test(message.text())) {
      errors.push(message.text().slice(0, 160));
    }
  });
  await page.goto(`${ui.baseUrl}/login`);
  await page.locator('[name="email"]').fill(ui.email);
  await page.locator('[name="password"]').fill(ui.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL("**/dashboard");
  return { context, page, errors };
}

export const adminUrl = (suffix) => `${ui.baseUrl}/dashboard/venues/${ui.venueId}/${suffix}`;

export function screenshot(page, name, options = {}) {
  return page.screenshot({ path: path.join(ui.shotsDir, name), ...options });
}

export function solidPng(width, height, color) {
  return sharp({ create: { width, height, channels: 4, background: color } })
    .png()
    .toBuffer();
}

/**
 * Собирает результаты проверок сценария и затем выводит каждую отдельным подтестом:
 * сценарии пошаговые, поэтому одна ошибка не должна обрывать остальные проверки.
 */
export function createChecker() {
  const results = [];
  return {
    check(name, ok, extra = "") {
      results.push({ name, ok: Boolean(ok), extra: String(extra) });
    },
    async report(t) {
      for (const result of results) {
        await t.test(result.name, () => assert.ok(result.ok, result.extra));
      }
    },
  };
}
