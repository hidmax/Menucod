import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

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

test(
  "Module 4: menu CRUD, price variants, stop-list, tenant isolation and subscription lock",
  { skip: skip ? "Set E2E_BASE_URL and DATABASE_URL to run the HTTP E2E suite." : false },
  async (t) => {
    await waitForApp();
    const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    const suffix = randomUUID().replaceAll("-", "").slice(0, 10);
    const password = "ModuleFourPass123";
    const clientEmail = `m4-client-${suffix}@test.local`;
    const outsiderEmail = `m4-other-${suffix}@test.local`;
    const ownerEmail = `m4-owner-${suffix}@test.local`;
    const testUserIds = [];
    const testOrganizationIds = [];
    const testVenueIds = [];
    let clientJar;

    try {
      const passwordHash = await bcrypt.hash(password, 10);
      const consent = { consentAcceptedAt: new Date(), consentVersion: "e2e-module4" };
      const [client, outsider, owner] = await Promise.all([
        prisma.user.create({
          data: {
            email: clientEmail,
            name: "Клиент Module 4",
            passwordHash,
            globalRole: "CLIENT",
            ...consent,
          },
          select: { id: true },
        }),
        prisma.user.create({
          data: {
            email: outsiderEmail,
            name: "Другой клиент Module 4",
            passwordHash,
            globalRole: "CLIENT",
            ...consent,
          },
          select: { id: true },
        }),
        prisma.user.create({
          data: {
            email: ownerEmail,
            name: "OWNER Module 4",
            passwordHash,
            globalRole: "OWNER",
            ...consent,
          },
          select: { id: true },
        }),
      ]);
      testUserIds.push(client.id, outsider.id, owner.id);

      const [organization, foreignOrganization] = await Promise.all([
        prisma.organization.create({
          data: { name: `M4 Org ${suffix}`, ownerUserId: client.id },
          select: { id: true },
        }),
        prisma.organization.create({
          data: { name: `M4 Foreign Org ${suffix}`, ownerUserId: outsider.id },
          select: { id: true },
        }),
      ]);
      testOrganizationIds.push(organization.id, foreignOrganization.id);

      const [venue, foreignVenue] = await Promise.all([
        prisma.venue.create({
          data: {
            organizationId: organization.id,
            name: `M4 Venue ${suffix}`,
            slug: `m4-${suffix}`,
            subscription: {
              create: {
                status: "TRIAL",
                plan: "MONTH",
                trialEndsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
              },
            },
          },
          select: { id: true },
        }),
        prisma.venue.create({
          data: {
            organizationId: foreignOrganization.id,
            name: `M4 Foreign Venue ${suffix}`,
            slug: `m4-foreign-${suffix}`,
            subscription: {
              create: {
                status: "TRIAL",
                plan: "MONTH",
                trialEndsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
              },
            },
          },
          select: { id: true },
        }),
      ]);
      testVenueIds.push(venue.id, foreignVenue.id);

      const foreignCategory = await prisma.category.create({
        data: { venueId: foreignVenue.id, name: "Чужая категория", sortOrder: 0 },
        select: { id: true },
      });
      const foreignDish = await prisma.dish.create({
        data: {
          categoryId: foreignCategory.id,
          name: "Чужое блюдо",
          basePriceKopecks: 1000,
        },
        select: { id: true },
      });

      clientJar = await login(clientEmail, password);
      const venueBase = `/api/dashboard/venues/${venue.id}`;

      const foreignVenueRead = await request(
        `/api/dashboard/venues/${foreignVenue.id}/categories`,
        {},
        clientJar,
      );
      assert.ok([403, 404].includes(foreignVenueRead.status));

      const createCategory = async (name) =>
        request(
          `${venueBase}/categories`,
          {
            method: "POST",
            headers: jsonHeaders,
            body: JSON.stringify({ name, iconKey: "utensils" }),
          },
          clientJar,
        );

      const categoryOneResponse = await createCategory(`Паста ${suffix}`);
      const categoryTwoResponse = await createCategory(`Пицца ${suffix}`);
      assert.equal(categoryOneResponse.status, 201);
      assert.equal(categoryTwoResponse.status, 201);
      const categoryOne = (await categoryOneResponse.json()).data;
      const categoryTwo = (await categoryTwoResponse.json()).data;

      const reorderCategories = await request(`${venueBase}/categories/reorder`, {
        method: "PATCH",
        headers: { ...jsonHeaders, cookie: clientJar.header() },
        body: JSON.stringify({ categoryIds: [categoryTwo.id, categoryOne.id] }),
      });
      assert.equal(reorderCategories.status, 200);
      const categoriesAfterSort = await request(`${venueBase}/categories`, {}, clientJar);
      const sortedCategories = (await categoriesAfterSort.json()).data;
      assert.deepEqual(
        sortedCategories.slice(0, 2).map(({ id, sortOrder }) => [id, sortOrder]),
        [
          [categoryTwo.id, 0],
          [categoryOne.id, 10],
        ],
      );

      const invalidForeignCategoryDish = await request(`${venueBase}/dishes`, {
        method: "POST",
        headers: { ...jsonHeaders, cookie: clientJar.header() },
        body: JSON.stringify({
          name: "Нельзя привязать к чужой категории",
          description: null,
          categoryId: foreignCategory.id,
          spiciness: 0,
          calories: null,
          allergens: [],
          weightValues: [],
          weightUnit: null,
          priceMode: "none",
          basePriceRubles: "",
          variants: [],
          image: { action: "keep" },
        }),
      });
      assert.equal(invalidForeignCategoryDish.status, 404);

      const variantDishResponse = await request(`${venueBase}/dishes`, {
        method: "POST",
        headers: { ...jsonHeaders, cookie: clientJar.header() },
        body: JSON.stringify({
          name: `Маргарита ${suffix}`,
          description: "Томат, сыр",
          categoryId: categoryTwo.id,
          spiciness: 0,
          calories: 620,
          allergens: ["gluten", "milk"],
          weightValues: [],
          weightUnit: null,
          priceMode: "variants",
          basePriceRubles: "",
          variants: [
            { label: "25 см", priceRubles: "850", weightValues: [400], weightUnit: "G" },
            { label: "35 см", priceRubles: "1250,50", weightValues: [650], weightUnit: "G" },
          ],
          image: { action: "keep" },
        }),
      });
      assert.equal(variantDishResponse.status, 201);
      const variantDish = (await variantDishResponse.json()).data;

      const noPriceDishResponse = await request(`${venueBase}/dishes`, {
        method: "POST",
        headers: { ...jsonHeaders, cookie: clientJar.header() },
        body: JSON.stringify({
          name: `Цена не задана ${suffix}`,
          description: null,
          categoryId: categoryTwo.id,
          spiciness: 1,
          calories: null,
          allergens: [],
          weightValues: [],
          weightUnit: null,
          priceMode: "none",
          basePriceRubles: "",
          variants: [],
          image: { action: "keep" },
        }),
      });
      assert.equal(noPriceDishResponse.status, 201);
      const noPriceDish = (await noPriceDishResponse.json()).data;
      const savedNoPrice = await prisma.dish.findUnique({
        where: { id: noPriceDish.id },
        select: { basePriceKopecks: true, variants: { select: { id: true } } },
      });
      assert.equal(savedNoPrice.basePriceKopecks, null);
      assert.deepEqual(savedNoPrice.variants, []);

      await t.test(
        "keep preserves media; shared keys survive detachment and storage failures do not fail the save",
        {
          skip: process.env.E2E_S3_STUB_URL
            ? false
            : "Run with the isolated S3 stub to verify actual storage calls",
        },
        async () => {
          const stub = new URL(process.env.E2E_S3_STUB_URL);
          assert.ok(["127.0.0.1", "localhost"].includes(stub.hostname));
          const form = new FormData();
          const base64 = await readFile(
            new URL("../fixtures/solid-16x12.heic.b64", import.meta.url),
            "utf8",
          );
          const heic = Buffer.from(base64, "base64");
          form.set("venueId", venue.id);
          form.set("preset", "dish");
          form.set("file", new Blob([heic], { type: "image/heic" }), "photo.heic");
          const uploaded = await request("/api/uploads", { method: "POST", body: form }, clientJar);
          assert.equal(uploaded.status, 201, await uploaded.clone().text());
          const image = (await uploaded.json()).data;
          assert.deepEqual([image.width, image.height, image.contentType], [12, 12, "image/webp"]);
          const objectKey = new URL(image.url).pathname.slice(1);
          const fixture = new URL(`/fixture?${new URLSearchParams({ key: objectKey })}`, stub);
          const inspect = async () => (await fetch(fixture)).json();
          const patchDish = (id, body) =>
            request(
              `${venueBase}/dishes/${id}`,
              {
                method: "PATCH",
                headers: jsonHeaders,
                body: JSON.stringify(body),
              },
              clientJar,
            );
          const noPrice = {
            name: `Цена не задана ${suffix}`,
            categoryId: categoryTwo.id,
            description: null,
            spiciness: 0,
            calories: null,
            allergens: [],
            weightValues: [],
            weightUnit: null,
            priceMode: "none",
            basePriceRubles: "",
            variants: [],
          };

          try {
            const keepId = variantDish.variants[0].id;
            const secondId = variantDish.variants[1].id;
            const pizza = {
              ...noPrice,
              name: `Маргарита ${suffix}`,
              priceMode: "variants",
              variants: [
                {
                  id: keepId,
                  label: "25 см",
                  priceRubles: "900",
                  weightValues: [400],
                  weightUnit: "G",
                },
                {
                  id: secondId,
                  label: "35 см",
                  priceRubles: "1250,50",
                  weightValues: [650],
                  weightUnit: "G",
                },
              ],
            };
            assert.equal(
              (
                await patchDish(variantDish.id, {
                  ...pizza,
                  image: { action: "set", key: image.key },
                })
              ).status,
              200,
            );
            const kept = await patchDish(variantDish.id, { ...pizza, image: { action: "keep" } });
            assert.equal(kept.status, 200, await kept.clone().text());
            assert.equal((await kept.json()).data.variants[0].id, keepId);
            assert.equal(
              (await prisma.dish.findUniqueOrThrow({ where: { id: variantDish.id } })).imageUrl,
              image.url,
            );
            assert.deepEqual(await inspect(), { exists: true, deletes: 0, denyDelete: false });

            assert.equal(
              (
                await patchDish(noPriceDish.id, {
                  ...noPrice,
                  image: { action: "set", key: image.key },
                })
              ).status,
              200,
            );
            assert.equal(
              (await patchDish(variantDish.id, { ...pizza, image: { action: "remove" } })).status,
              200,
            );
            assert.equal((await inspect()).deletes, 0);
            assert.equal(
              await prisma.dishImageRetirement.findUnique({ where: { key: image.key } }),
              null,
            );

            await fetch(fixture, { method: "POST" });
            assert.equal(
              (await patchDish(noPriceDish.id, { ...noPrice, image: { action: "remove" } })).status,
              200,
            );
            assert.deepEqual(await inspect(), { exists: true, deletes: 1, denyDelete: true });
            assert.equal(
              (await prisma.dish.findUniqueOrThrow({ where: { id: noPriceDish.id } })).imageKey,
              null,
            );
            assert.ok(await prisma.dishImageRetirement.findUnique({ where: { key: image.key } }));
            assert.equal(
              (
                await patchDish(noPriceDish.id, {
                  ...noPrice,
                  image: { action: "set", key: image.key },
                })
              ).status,
              409,
            );
          } finally {
            await prisma.dishImageRetirement.deleteMany({ where: { key: image.key } });
          }
        },
      );

      const stopResponse = await request(
        `${venueBase}/dishes/${variantDish.id}/stop-list`,
        {
          method: "PATCH",
          headers: jsonHeaders,
          body: JSON.stringify({ inStopList: true }),
        },
        clientJar,
      );
      assert.equal(stopResponse.status, 200);
      assert.equal((await stopResponse.json()).data.inStopList, true);
      const stopOnly = await request(
        `${venueBase}/dishes?categoryId=${categoryTwo.id}&stopOnly=1`,
        {},
        clientJar,
      );
      assert.deepEqual(
        (await stopOnly.json()).data.map(({ id }) => id),
        [variantDish.id],
      );

      const foreignDishStop = await request(
        `${venueBase}/dishes/${foreignDish.id}/stop-list`,
        {
          method: "PATCH",
          headers: jsonHeaders,
          body: JSON.stringify({ inStopList: true }),
        },
        clientJar,
      );
      assert.equal(foreignDishStop.status, 404);

      const menuPage = await request(`/dashboard/venues/${venue.id}/menu`, {}, clientJar);
      assert.equal(menuPage.status, 200);
      const menuHtml = await menuPage.text();
      assert.ok(menuHtml.includes(`Цена не задана ${suffix}`));
      assert.ok(menuHtml.includes("Разделы"));

      await prisma.subscription.update({
        where: { venueId: venue.id },
        data: { status: "GRACE" },
      });
      const graceToggle = await request(
        `${venueBase}/dishes/${noPriceDish.id}/stop-list`,
        {
          method: "PATCH",
          headers: jsonHeaders,
          body: JSON.stringify({ inStopList: true }),
        },
        clientJar,
      );
      assert.equal(graceToggle.status, 423);
      assert.equal((await graceToggle.json()).code, "MENU_EDIT_LOCKED");

      const ownerJar = await login(ownerEmail, password);
      const ownerOverride = await request(
        `${venueBase}/dishes/${noPriceDish.id}/stop-list`,
        {
          method: "PATCH",
          headers: jsonHeaders,
          body: JSON.stringify({ inStopList: true }),
        },
        ownerJar,
      );
      assert.equal(ownerOverride.status, 200);

      const menuAuditCount = await prisma.auditLog.count({
        where: {
          actorUserId: client.id,
          action: {
            in: [
              "MENU_CATEGORY_CREATED",
              "MENU_CATEGORIES_REORDERED",
              "MENU_DISH_CREATED",
              "MENU_DISH_STOP_LIST_UPDATED",
            ],
          },
        },
      });
      assert.ok(menuAuditCount >= 5);
    } finally {
      if (testVenueIds.length) {
        await prisma.auditLog.deleteMany({ where: { entityId: { in: testVenueIds } } });
        await prisma.dishVariant.deleteMany({
          where: { dish: { category: { venueId: { in: testVenueIds } } } },
        });
        await prisma.dish.deleteMany({ where: { category: { venueId: { in: testVenueIds } } } });
        await prisma.category.deleteMany({ where: { venueId: { in: testVenueIds } } });
        await prisma.venue.deleteMany({ where: { id: { in: testVenueIds } } });
      }
      if (testOrganizationIds.length) {
        await prisma.organization.deleteMany({ where: { id: { in: testOrganizationIds } } });
      }
      if (testUserIds.length) {
        await prisma.auditLog.deleteMany({ where: { actorUserId: { in: testUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: testUserIds } } });
      }
      await prisma.$disconnect();
    }
  },
);
