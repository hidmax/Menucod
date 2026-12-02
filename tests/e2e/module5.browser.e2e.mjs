import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { chromium } from "playwright";

const baseUrl = process.env.E2E_BASE_URL;
const databaseUrl = process.env.DATABASE_URL;
const chromeCandidates = [
  process.env.CHROME_PATH,
  process.env.PROGRAMFILES
    ? path.join(process.env.PROGRAMFILES, "Google", "Chrome", "Application", "chrome.exe")
    : null,
  process.env["PROGRAMFILES(X86)"]
    ? path.join(process.env["PROGRAMFILES(X86)"], "Microsoft", "Edge", "Application", "msedge.exe")
    : null,
  process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, "Google", "Chrome", "Application", "chrome.exe")
    : null,
  chromium.executablePath(),
].filter((candidate) => Boolean(candidate));
const executablePath = chromeCandidates.find(existsSync);
const skip = !baseUrl || !databaseUrl || !executablePath;

class CookieJar {
  constructor() {
    this.values = new Map();
  }

  add(response) {
    for (const cookie of response.headers.getSetCookie?.() ?? []) {
      const [pair, ...attributes] = cookie.split(";");
      const separator = pair.indexOf("=");
      if (separator < 0) continue;
      const name = pair.slice(0, separator).trim();
      const value = pair.slice(separator + 1).trim();
      if (attributes.some((attribute) => /max-age=0/i.test(attribute.trim()))) {
        this.values.delete(name);
      } else {
        this.values.set(name, value);
      }
    }
  }

  header() {
    return [...this.values.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
  }
}

async function apiRequest(path, options = {}, jar) {
  const headers = new Headers(options.headers);
  if (!headers.has("x-forwarded-for")) headers.set("x-forwarded-for", "127.0.0.1");
  if (jar) headers.set("cookie", jar.header());
  if (options.method && options.method !== "GET" && options.method !== "HEAD") {
    if (!headers.has("origin")) headers.set("origin", baseUrl);
  }
  const response = await fetch(new URL(path, baseUrl), {
    ...options,
    headers,
    redirect: "manual",
  });
  jar?.add(response);
  return response;
}

async function login(email, password) {
  const jar = new CookieJar();
  const csrfResponse = await apiRequest("/api/auth/csrf", {}, jar);
  assert.equal(csrfResponse.status, 200);
  const { csrfToken } = await csrfResponse.json();
  const body = new URLSearchParams({
    csrfToken,
    email,
    password,
    callbackUrl: `${baseUrl}/dashboard`,
  });
  await apiRequest(
    "/api/auth/callback/credentials",
    {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        "x-auth-return-redirect": "1",
      },
      body,
    },
    jar,
  );
  assert.ok(
    jar.values.has("authjs.session-token") || jar.values.has("__Secure-authjs.session-token"),
  );
  return jar;
}

test(
  "Module 5 browser E2E: verify prices and stop-list before showing the cart to a waiter",
  {
    skip: skip ? "Set E2E_BASE_URL, DATABASE_URL and CHROME_PATH (or install Chrome/Edge)." : false,
  },
  async () => {
    const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    const suffix = randomUUID().replaceAll("-", "").slice(0, 10);
    const email = `m5-browser-${suffix}@test.local`;
    const password = "ModuleFiveBrowserPass123";
    const slug = `m5-browser-${suffix}`;
    let userId;
    let organizationId;
    let venueId;
    let categoryId;
    let dishId;
    let browser;

    try {
      const user = await prisma.user.create({
        data: {
          email,
          name: "Module 5 Browser E2E",
          passwordHash: await bcrypt.hash(password, 10),
          globalRole: "CLIENT",
          consentAcceptedAt: new Date(),
          consentVersion: "e2e-module5",
        },
        select: { id: true },
      });
      userId = user.id;
      const organization = await prisma.organization.create({
        data: { name: `M5 Browser Org ${suffix}`, ownerUserId: user.id },
        select: { id: true },
      });
      organizationId = organization.id;
      const venue = await prisma.venue.create({
        data: {
          organizationId: organization.id,
          name: `M5 Browser Venue ${suffix}`,
          slug,
          subscription: {
            create: {
              status: "TRIAL",
              plan: "MONTH",
              trialEndsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
            },
          },
        },
        select: { id: true },
      });
      venueId = venue.id;
      const category = await prisma.category.create({
        data: {
          venueId: venue.id,
          name: "Тестовые блюда",
          sortOrder: 0,
        },
        select: { id: true },
      });
      categoryId = category.id;
      const dish = await prisma.dish.create({
        data: {
          categoryId: category.id,
          name: `Пицца ${suffix}`,
          description: "Проверка списка для официанта",
          basePriceKopecks: null,
          variants: {
            create: [
              { label: "25 см", priceKopecks: 85000, sortOrder: 0 },
              { label: "35 см", priceKopecks: 120000, sortOrder: 10 },
            ],
          },
        },
        select: { id: true },
      });
      dishId = dish.id;
      const secondDish = await prisma.dish.create({
        data: { categoryId, name: `Салат ${suffix}`, basePriceKopecks: 35_000 },
        select: { id: true },
      });
      const chosenVariant = await prisma.dishVariant.findFirstOrThrow({
        where: { dishId, label: "25 см" },
      });
      const otherVariant = await prisma.dishVariant.findFirstOrThrow({
        where: { dishId, label: "35 см" },
      });

      browser = await chromium.launch({ headless: true, executablePath });
      const page = await browser.newPage();
      await page.goto(new URL(`/r/${slug}`, baseUrl).toString(), { waitUntil: "domcontentloaded" });

      const dishCard = page.getByRole("button", { name: new RegExp(`^Пицца ${suffix}`) });
      await dishCard.waitFor({ state: "visible" });
      await dishCard.click();

      const dishDialog = page.getByRole("dialog", { name: `Блюдо: Пицца ${suffix}` });
      await dishDialog.waitFor({ state: "visible" });
      await dishDialog.getByRole("radio", { name: /25 см/ }).check();
      await dishDialog
        .getByRole("button", { name: `Добавить в мой выбор: Пицца ${suffix}` })
        .click();
      await dishDialog
        .getByRole("button", { name: `Увеличить количество Пицца ${suffix}` })
        .waitFor();
      await dishDialog.getByRole("button", { name: /Вернуться в меню/ }).click();
      await dishDialog.waitFor({ state: "hidden" });
      await page.getByRole("button", { name: `Добавить в мой выбор: Салат ${suffix}` }).click();

      const cartButton = page.getByRole("button", { name: /Мой выбор/ });
      await cartButton.waitFor({ state: "visible" });
      assert.match(await cartButton.innerText(), /1\s200 ₽/);
      await cartButton.click();

      const cartDialog = page.getByRole("dialog", { name: "Список для заказа" });
      await cartDialog
        .getByText("Онлайн-заказа нет", { exact: false })
        .waitFor({ state: "visible" });
      // Правки идут через API, как в реальной работе: это сбрасывает кэш публичной страницы.
      const jar = await login(email, password);
      const jsonHeaders = { "content-type": "application/json" };
      const stopListResponse = await apiRequest(
        `/api/dashboard/venues/${venueId}/dishes/${secondDish.id}/stop-list`,
        { method: "PATCH", headers: jsonHeaders, body: JSON.stringify({ inStopList: true }) },
        jar,
      );
      assert.equal(stopListResponse.status, 200, await stopListResponse.clone().text());
      const priceResponse = await apiRequest(
        `/api/dashboard/venues/${venueId}/dishes/${dishId}`,
        {
          method: "PATCH",
          headers: jsonHeaders,
          body: JSON.stringify({
            name: `Пицца ${suffix}`,
            description: "Проверка списка для официанта",
            categoryId,
            spiciness: 0,
            calories: null,
            allergens: [],
            weightValues: [],
            weightUnit: null,
            priceMode: "variants",
            basePriceRubles: "",
            variants: [
              {
                id: chosenVariant.id,
                label: "25 см",
                priceRubles: "910",
                weightValues: [],
                weightUnit: null,
              },
              {
                id: otherVariant.id,
                label: "35 см",
                priceRubles: "1200",
                weightValues: [],
                weightUnit: null,
              },
            ],
            image: { action: "keep" },
          }),
        },
        jar,
      );
      assert.equal(priceResponse.status, 200, await priceResponse.clone().text());
      // The list has no "show to the waiter" step: the guest shows the list itself.
      assert.equal(await cartDialog.getByRole("button", { name: "Показать официанту" }).count(), 0);
      assert.equal(
        await page.getByRole("dialog", { name: "Список заказа для официанта" }).count(),
        0,
      );

      // Reopening the list re-checks it against the live menu.
      await cartDialog.getByRole("button", { name: "Закрыть" }).click();
      await cartDialog.waitFor({ state: "hidden" });
      await cartButton.click();
      await cartDialog.getByText(/Недоступные позиции убраны/).waitFor();
      assert.equal(await cartDialog.getByText(`Салат ${suffix}`).count(), 0);
      assert.match(await cartDialog.innerText(), /910 ₽/);
      await cartDialog.getByText("25 см").waitFor({ state: "visible" });
      const savedCart = await page.evaluate(
        (storageKey) => JSON.parse(localStorage.getItem(storageKey) ?? "[]"),
        `digitalmenu-cart:${slug}`,
      );
      assert.equal(savedCart.length, 1);
      assert.equal(savedCart[0].variantLabel, "25 см");
      assert.equal(savedCart[0].quantity, 1);
      assert.equal(savedCart[0].priceKopecks, 91_000);
      await page.reload();
      await cartButton.waitFor();
      assert.match(await cartButton.innerText(), /910 ₽/);
    } catch (error) {
      if (error instanceof Error) {
        error.message = `${error.message}\nChromium executable: ${executablePath ?? "not found"}`;
      }
      throw error;
    } finally {
      await browser?.close().catch(() => {});
      if (dishId) await prisma.dishVariant.deleteMany({ where: { dishId } });
      if (dishId) await prisma.dish.deleteMany({ where: { id: dishId } });
      if (categoryId) await prisma.category.deleteMany({ where: { id: categoryId } });
      if (venueId) await prisma.venue.deleteMany({ where: { id: venueId } });
      if (organizationId) await prisma.organization.deleteMany({ where: { id: organizationId } });
      if (userId) await prisma.user.deleteMany({ where: { id: userId } });
      await prisma.$disconnect();
    }
  },
);
