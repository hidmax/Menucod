import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import sharp from "sharp";

const baseUrl = process.env.E2E_BASE_URL;
const databaseUrl = process.env.DATABASE_URL;
const skip = !baseUrl || !databaseUrl;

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

async function request(path, options = {}, jar) {
  const headers = new Headers(options.headers);
  if (!headers.has("x-forwarded-for")) headers.set("x-forwarded-for", "127.0.0.1");
  if (jar) headers.set("cookie", jar.header());
  if (options.method && options.method !== "GET" && options.method !== "HEAD") {
    if (!headers.has("origin")) headers.set("origin", baseUrl);
  }
  const response = await fetch(new URL(path, baseUrl), {
    ...options,
    headers,
    redirect: options.redirect ?? "manual",
  });
  jar?.add(response);
  return response;
}

async function login(email, password) {
  const jar = new CookieJar();
  const csrfResponse = await request("/api/auth/csrf", {}, jar);
  assert.equal(csrfResponse.status, 200);
  const { csrfToken } = await csrfResponse.json();
  const body = new URLSearchParams({
    csrfToken,
    email,
    password,
    callbackUrl: `${baseUrl}/dashboard`,
  });
  await request(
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

async function waitForApp() {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(new URL("/privacy", baseUrl));
      if (response.ok) return;
    } catch {
      // App server may still be starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Application did not become ready at ${baseUrl}`);
}

const jsonHeaders = { "content-type": "application/json" };

async function png(width, height) {
  return sharp({
    create: { width, height, channels: 4, background: { r: 120, g: 60, b: 200, alpha: 1 } },
  })
    .png()
    .toBuffer();
}

test(
  "Module 8: banners, logo mode, category icons, nutrition, menu options, dish move and GRACE days",
  {
    skip:
      skip || !process.env.E2E_S3_STUB_URL
        ? "Set E2E_BASE_URL, DATABASE_URL and E2E_S3_STUB_URL to run this suite."
        : false,
  },
  async () => {
    await waitForApp();
    const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    const suffix = randomUUID().replaceAll("-", "").slice(0, 10);
    const password = "ModuleEightPass123";
    const clientEmail = `m8-client-${suffix}@test.local`;
    const ownerEmail = `m8-owner-${suffix}@test.local`;
    const userIds = [];
    let organizationId;
    let venueId;

    try {
      const passwordHash = await bcrypt.hash(password, 10);
      const consent = { consentAcceptedAt: new Date(), consentVersion: "e2e-module8" };
      const client = await prisma.user.create({
        data: {
          email: clientEmail,
          name: "Клиент M8",
          passwordHash,
          globalRole: "CLIENT",
          ...consent,
        },
        select: { id: true },
      });
      const owner = await prisma.user.create({
        data: {
          email: ownerEmail,
          name: "OWNER M8",
          passwordHash,
          globalRole: "OWNER",
          ...consent,
        },
        select: { id: true },
      });
      userIds.push(client.id, owner.id);
      const organization = await prisma.organization.create({
        data: { name: `M8 Org ${suffix}`, ownerUserId: client.id },
        select: { id: true },
      });
      organizationId = organization.id;
      const venue = await prisma.venue.create({
        data: {
          organizationId,
          name: `M8 Venue ${suffix}`,
          slug: `m8-${suffix}`,
          subscription: {
            create: {
              status: "ACTIVE",
              plan: "MONTH",
              currentPeriodEnd: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
            },
          },
        },
        select: { id: true },
      });
      venueId = venue.id;
      const base = `/api/dashboard/venues/${venueId}`;
      const clientJar = await login(clientEmail, password);
      const ownerJar = await login(ownerEmail, password);

      const upload = async (preset, buffer, jar = clientJar) => {
        const form = new FormData();
        form.set("venueId", venueId);
        form.set("preset", preset);
        form.set("file", new Blob([buffer], { type: "image/png" }), `${preset}.png`);
        return request("/api/uploads", { method: "POST", body: form }, jar);
      };

      // Баннеры: автообрезка до нужных пропорций, слишком маленькие отклоняются.
      const header = await upload("header", await png(1500, 1500));
      assert.equal(header.status, 201, await header.clone().text());
      const headerData = (await header.json()).data;
      assert.deepEqual([headerData.width, headerData.height], [1080, 1350]);

      const tinyHeader = await upload("header", await png(200, 200));
      assert.equal(tinyHeader.status, 422);

      const logo = await upload("logo", await png(2000, 600));
      assert.equal(logo.status, 201, await logo.clone().text());
      const logoData = (await logo.json()).data;
      assert.ok(logoData.width <= 1024 && logoData.height <= 512);

      const icon = await upload("icon", await png(400, 400));
      assert.equal(icon.status, 201, await icon.clone().text());
      const iconData = (await icon.json()).data;
      assert.ok(iconData.width <= 50 && iconData.height <= 50);

      // Настройки оформления: режим «Логотип на фоне».
      const settingsResponse = await request(base, {}, clientJar);
      assert.equal(settingsResponse.status, 200);
      const settings = (await settingsResponse.json()).data;
      const settingsBody = {
        name: settings.name,
        slug: settings.slug,
        organizationId: settings.organizationId,
        contacts: settings.contacts,
        theme: {
          backgroundColor: settings.theme.backgroundColor,
          textColor: settings.theme.textColor,
          accentColor: settings.theme.accentColor,
          fontKey: settings.theme.fontKey,
          cardDisplay: settings.theme.cardDisplay,
          bannerMode: "logo",
          logoKey: logoData.key,
          coverKey: headerData.key,
        },
      };
      const saved = await request(
        base,
        { method: "PATCH", headers: jsonHeaders, body: JSON.stringify(settingsBody) },
        clientJar,
      );
      assert.equal(saved.status, 200, await saved.clone().text());
      const reread = (await (await request(base, {}, clientJar)).json()).data;
      assert.equal(reread.theme.bannerMode, "logo");

      // Тема: «Светлая»/«Тёмная» жёстко задают цвета, «Свои цвета» сохраняются отдельно.
      const customColors = {
        backgroundColor: "#102030",
        textColor: "#EEEEEE",
        accentColor: "#FF8800",
      };
      const saveTheme = async (colorMode, colors) => {
        const response = await request(
          base,
          {
            method: "PATCH",
            headers: { ...jsonHeaders },
            body: JSON.stringify({
              ...settingsBody,
              theme: { ...settingsBody.theme, ...colors, colorMode, customColors },
            }),
          },
          clientJar,
        );
        assert.equal(response.status, 200, await response.clone().text());
        return (await (await request(base, {}, clientJar)).json()).data.theme;
      };
      const custom = await saveTheme("custom", customColors);
      assert.equal(custom.colorMode, "custom");
      assert.equal(custom.backgroundColor, "#102030");
      const lightTheme = await saveTheme("light", customColors);
      assert.equal(lightTheme.colorMode, "light");
      assert.equal(lightTheme.backgroundColor, "#F6F0E6");
      assert.deepEqual(lightTheme.customColors, customColors);
      const darkTheme = await saveTheme("dark", customColors);
      assert.equal(darkTheme.backgroundColor, "#14110F");
      assert.equal(darkTheme.customColors.accentColor, "#FF8800");
      const backToCustom = await saveTheme("custom", customColors);
      assert.equal(backToCustom.accentColor, "#FF8800");
      const foreignKey = await request(
        base,
        {
          method: "PATCH",
          headers: jsonHeaders,
          body: JSON.stringify({
            ...settingsBody,
            theme: { ...settingsBody.theme, coverKey: `venues/other/header/${randomUUID()}.webp` },
          }),
        },
        clientJar,
      );
      assert.equal(foreignKey.status, 400);

      // Разделы: новый — наверху; иконка заменяется своей картинкой.
      const makeCategory = async (name, extra = {}) => {
        const response = await request(
          `${base}/categories`,
          {
            method: "POST",
            headers: jsonHeaders,
            body: JSON.stringify({ name, iconKey: "utensils", ...extra }),
          },
          clientJar,
        );
        assert.equal(response.status, 201, await response.clone().text());
        return (await response.json()).data;
      };
      const bottom = await makeCategory(`Нижняя ${suffix}`);
      const top = await makeCategory(`Верхняя ${suffix}`, { position: "top" });
      const withIcon = await request(
        `${base}/categories/${top.id}`,
        {
          method: "PATCH",
          headers: jsonHeaders,
          body: JSON.stringify({ name: top.name, iconKey: null, iconImageKey: iconData.key }),
        },
        clientJar,
      );
      assert.equal(withIcon.status, 200, await withIcon.clone().text());
      const list = (await (await request(`${base}/categories`, {}, clientJar)).json()).data;
      assert.deepEqual(
        list.map(({ id }) => id),
        [top.id, bottom.id],
      );
      assert.ok(list[0].iconImageUrl);

      // Блюдо: свой аллерген и КБЖУ, затем перенос в другой раздел.
      const created = await request(
        `${base}/dishes`,
        {
          method: "POST",
          headers: jsonHeaders,
          body: JSON.stringify({
            name: "Боул",
            description: null,
            categoryId: top.id,
            spiciness: 0,
            calories: 420,
            proteins: 28.5,
            fats: 12,
            carbs: 40.25,
            allergens: ["gluten", "кориандр"],
            weightValues: [350],
            weightUnit: "G",
            priceMode: "single",
            basePriceRubles: "590",
            variants: [],
            image: { action: "keep" },
          }),
        },
        clientJar,
      );
      assert.equal(created.status, 201, await created.clone().text());
      const dish = (await created.json()).data;
      const dishes = (await (await request(`${base}/dishes`, {}, clientJar)).json()).data;
      const savedDish = dishes.find(({ id }) => id === dish.id);
      assert.deepEqual(savedDish.allergens, ["gluten", "кориандр"]);
      assert.deepEqual([savedDish.proteins, savedDish.fats, savedDish.carbs], [28.5, 12, 40.3]);

      const moved = await request(
        `${base}/dishes/${dish.id}/move`,
        { method: "PATCH", headers: jsonHeaders, body: JSON.stringify({ categoryId: bottom.id }) },
        clientJar,
      );
      assert.equal(moved.status, 200, await moved.clone().text());
      const afterMove = await prisma.dish.findUnique({
        where: { id: dish.id },
        select: { categoryId: true },
      });
      assert.equal(afterMove.categoryId, bottom.id);

      // Поля карточки блюда включаются и отключаются для всего заведения.
      const optionsUrl = `${base}/menu-options`;
      const options = await request(
        optionsUrl,
        {
          method: "PATCH",
          headers: jsonHeaders,
          body: JSON.stringify({ allergens: false, calories: true, nutrition: true }),
        },
        clientJar,
      );
      assert.equal(options.status, 200, await options.clone().text());
      const stored = await prisma.venue.findUnique({
        where: { id: venueId },
        select: { menuOptionsJson: true },
      });
      assert.deepEqual(stored.menuOptionsJson, {
        allergens: false,
        calories: true,
        nutrition: true,
      });
      const badOptions = await request(
        optionsUrl,
        { method: "PATCH", headers: jsonHeaders, body: JSON.stringify({ allergens: "no" }) },
        clientJar,
      );
      assert.equal(badOptions.status, 400);
      const publicPage = await request(`/r/m8-${suffix}`);
      assert.equal(publicPage.status, 200);

      // Льготный период: только OWNER, 0–90 дней или сброс.
      const graceUrl = `/api/dashboard/billing/subscriptions/${venueId}`;
      const patchGrace = (days, jar) =>
        request(
          graceUrl,
          {
            method: "PATCH",
            headers: jsonHeaders,
            body: JSON.stringify({ action: "setGraceDays", days }),
          },
          jar,
        );
      assert.ok([403, 404].includes((await patchGrace(10, clientJar)).status));
      assert.equal((await patchGrace(10, ownerJar)).status, 200);
      assert.equal(
        (await prisma.venue.findUnique({ where: { id: venueId } })).graceDaysOverride,
        10,
      );
      assert.equal((await patchGrace(91, ownerJar)).status, 400);
      assert.equal((await patchGrace(null, ownerJar)).status, 200);
      assert.equal(
        (await prisma.venue.findUnique({ where: { id: venueId } })).graceDaysOverride,
        null,
      );
    } finally {
      if (venueId) {
        await prisma.auditLog.deleteMany({ where: { entityId: { in: [venueId] } } });
        await prisma.dishVariant.deleteMany({ where: { dish: { category: { venueId } } } });
        await prisma.dish.deleteMany({ where: { category: { venueId } } });
        await prisma.category.deleteMany({ where: { venueId } });
        await prisma.venue.deleteMany({ where: { id: venueId } });
      }
      if (organizationId) await prisma.organization.deleteMany({ where: { id: organizationId } });
      await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      await prisma.$disconnect();
    }
  },
);
