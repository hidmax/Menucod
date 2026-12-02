import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const baseUrl = process.env.E2E_BASE_URL;
const databaseUrl = process.env.DATABASE_URL;
const skip = !baseUrl || !databaseUrl;

test(
  "Module 5: public menu, historical slug redirect, stop-list filtering and suspension",
  { skip: skip ? "Set E2E_BASE_URL and DATABASE_URL to run the HTTP E2E suite." : false },
  async () => {
    const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    const suffix = randomUUID().replaceAll("-", "").slice(0, 10);
    const slug = `public-${suffix}`;
    const oldSlug = `old-public-${suffix}`;
    const organizationIds = [];
    const venueIds = [];

    try {
      const owner = await prisma.user.create({
        data: {
          email: `m5-public-${suffix}@test.local`,
          name: "Public menu fixture",
          passwordHash: "not-used-for-public-route-test",
          globalRole: "CLIENT",
          consentAcceptedAt: new Date(),
          consentVersion: "e2e-module5",
        },
        select: { id: true },
      });
      const organization = await prisma.organization.create({
        data: { name: `M5 Public Org ${suffix}`, ownerUserId: owner.id },
        select: { id: true },
      });
      organizationIds.push(organization.id);

      const venue = await prisma.venue.create({
        data: {
          organizationId: organization.id,
          name: `Публичное меню ${suffix}`,
          slug,
          subscription: {
            create: {
              status: "TRIAL",
              plan: "MONTH",
              trialEndsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
            },
          },
          slugHistory: { create: { oldSlug } },
        },
        select: { id: true },
      });
      venueIds.push(venue.id);

      await prisma.category.create({
        data: {
          venueId: venue.id,
          name: `Основное ${suffix}`,
          iconKey: "utensils",
          sortOrder: 0,
          dishes: {
            create: [
              {
                name: `Паста с вариантами ${suffix}`,
                description: "Домашняя паста",
                basePriceKopecks: null,
                sortOrder: 0,
                variants: {
                  create: [
                    { label: "250 г", priceKopecks: 85000, weightValues: [250], weightUnit: "G" },
                    { label: "400 г", priceKopecks: 120000, weightValues: [400], weightUnit: "G" },
                  ],
                },
              },
              {
                name: `Без цены ${suffix}`,
                description: null,
                basePriceKopecks: null,
                sortOrder: 10,
              },
              {
                name: `Скрытое стоп-листом ${suffix}`,
                description: null,
                basePriceKopecks: 50000,
                inStopList: true,
                sortOrder: 20,
              },
            ],
          },
        },
        select: { id: true },
      });

      await prisma.category.create({
        data: {
          venueId: venue.id,
          name: `Скрытая категория ${suffix}`,
          sortOrder: 10,
          isActive: false,
          dishes: {
            create: {
              name: `Блюдо скрытой категории ${suffix}`,
              basePriceKopecks: 45000,
            },
          },
        },
        select: { id: true },
      });

      const publicResponse = await fetch(new URL(`/r/${slug}`, baseUrl), {
        redirect: "manual",
      });
      assert.equal(publicResponse.status, 200);
      const publicHtml = await publicResponse.text();
      assert.ok(publicHtml.includes(`Публичное меню ${suffix}`));
      assert.ok(publicHtml.includes(`Паста с вариантами ${suffix}`));
      assert.ok(publicHtml.includes(`Без цены ${suffix}`));
      assert.ok(publicHtml.includes("Уточняйте у официанта"));
      assert.ok(!publicHtml.includes(`Скрытое стоп-листом ${suffix}`));
      assert.ok(!publicHtml.includes(`Блюдо скрытой категории ${suffix}`));

      const graceSubscription = await prisma.subscription.update({
        where: { venueId: venue.id },
        data: { status: "GRACE" },
      });
      assert.equal(graceSubscription.status, "GRACE");
      const graceMenu = await fetch(new URL(`/r/${slug}`, baseUrl), { redirect: "manual" });
      assert.equal(graceMenu.status, 200);
      assert.ok((await graceMenu.text()).includes(`Паста с вариантами ${suffix}`));

      const oldSlugResponse = await fetch(new URL(`/r/${oldSlug}`, baseUrl), {
        redirect: "manual",
      });
      assert.equal(oldSlugResponse.status, 301);
      assert.equal(
        new URL(oldSlugResponse.headers.get("location"), baseUrl).pathname,
        `/r/${slug}`,
      );

      // SUSPENDED переводим через cron, как в проде: cron сбрасывает кэш публичной страницы.
      const cronSecret = process.env.CRON_SECRET;
      assert.ok(cronSecret, "Set CRON_SECRET to run the suspension flow.");
      await prisma.subscription.update({
        where: { venueId: venue.id },
        data: { trialEndsAt: new Date(Date.now() - 60 * 60 * 1000) },
      });
      const toGrace = await request("/api/cron/subscriptions", {
        method: "POST",
        headers: { authorization: `Bearer ${cronSecret}` },
      });
      assert.equal(toGrace.status, 200, await toGrace.clone().text());
      await prisma.subscription.update({
        where: { venueId: venue.id },
        data: { graceEndsAt: new Date(Date.now() - 60 * 60 * 1000) },
      });
      const toSuspended = await request("/api/cron/subscriptions", {
        method: "POST",
        headers: { authorization: `Bearer ${cronSecret}` },
      });
      assert.equal(toSuspended.status, 200, await toSuspended.clone().text());
      const suspendedResponse = await fetch(new URL(`/r/${slug}`, baseUrl), {
        redirect: "manual",
      });
      assert.equal(suspendedResponse.status, 200);
      const suspendedHtml = await suspendedResponse.text();
      assert.ok(suspendedHtml.includes("Меню временно недоступно"));
      assert.ok(!suspendedHtml.includes(`Блюдо с начинками ${suffix}`));
      assert.match(suspendedHtml, /noindex/i);
    } finally {
      if (venueIds.length) {
        await prisma.dishVariant.deleteMany({
          where: { dish: { category: { venueId: { in: venueIds } } } },
        });
        await prisma.dish.deleteMany({ where: { category: { venueId: { in: venueIds } } } });
        await prisma.category.deleteMany({ where: { venueId: { in: venueIds } } });
        await prisma.slugHistory.deleteMany({ where: { venueId: { in: venueIds } } });
        await prisma.venue.deleteMany({ where: { id: { in: venueIds } } });
      }
      if (organizationIds.length) {
        await prisma.organization.deleteMany({ where: { id: { in: organizationIds } } });
      }
      await prisma.user.deleteMany({ where: { email: `m5-public-${suffix}@test.local` } });
      await prisma.$disconnect();
    }
  },
);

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
  const response = await fetch(new URL(path, baseUrl), { ...options, headers, redirect: "manual" });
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

test(
  "Module 5: slug cache — создание заведения с ранее запрошенным slug сразу отдаёт 200",
  { skip: skip ? "Set E2E_BASE_URL and DATABASE_URL to run the HTTP E2E suite." : false },
  async () => {
    const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    const suffix = randomUUID().replaceAll("-", "").slice(0, 10);
    const freshSlug = `fresh-${suffix}`;
    const email = `m5-fresh-${suffix}@test.local`;
    const password = "ModuleFiveFreshPass123";
    let organizationId;
    let venueId;

    try {
      const owner = await prisma.user.create({
        data: {
          email,
          name: "Fresh slug owner",
          passwordHash: await bcrypt.hash(password, 10),
          globalRole: "CLIENT",
          consentAcceptedAt: new Date(),
          consentVersion: "e2e-module5",
        },
        select: { id: true },
      });
      const organization = await prisma.organization.create({
        data: { name: `M5 Fresh Org ${suffix}`, ownerUserId: owner.id },
        select: { id: true },
      });
      organizationId = organization.id;

      // 1. Закэшировать «не найден» для будущего slug.
      const miss = await fetch(new URL(`/r/${freshSlug}`, baseUrl), { redirect: "manual" });
      assert.equal(miss.status, 404);

      const jar = await login(email, password);

      // 2. Создать заведение с этим slug (инвалидирует «не найден»).
      const created = await request(
        "/api/dashboard/venues",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: `Fresh ${suffix}`, slug: freshSlug, organizationId }),
        },
        jar,
      );
      assert.equal(created.status, 201, await created.clone().text());
      venueId = (await created.json()).data.id;

      // 3. Сразу после создания — 200, а не закэшированный 404.
      const afterCreate = await fetch(new URL(`/r/${freshSlug}`, baseUrl), { redirect: "manual" });
      assert.equal(afterCreate.status, 200);
      assert.ok((await afterCreate.text()).includes(`Fresh ${suffix}`));
    } finally {
      if (venueId) {
        await prisma.slugHistory.deleteMany({ where: { venueId } });
        await prisma.venue.deleteMany({ where: { id: venueId } });
      }
      if (organizationId) await prisma.organization.deleteMany({ where: { id: organizationId } });
      await prisma.auditLog.deleteMany({
        where: {
          actorUserId: {
            in: await prisma.user
              .findMany({ where: { email }, select: { id: true } })
              .then((rows) => rows.map((row) => row.id)),
          },
        },
      });
      await prisma.user.deleteMany({ where: { email } });
      await prisma.$disconnect();
    }
  },
);
