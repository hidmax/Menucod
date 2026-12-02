import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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
      // The dev/production server may still be starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Application did not become ready at ${baseUrl}`);
}

test(
  "Module 3: authenticated org/venue CRUD, tenant isolation, slug redirects, contacts and QR",
  { skip: skip ? "Set E2E_BASE_URL and DATABASE_URL to run the HTTP E2E suite." : false },
  async (t) => {
    await waitForApp();
    const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    const suffix = randomUUID().replaceAll("-", "").slice(0, 10);
    const password = "ModuleThreePass123";
    const clientEmail = `m3-client-${suffix}@test.local`;
    const outsiderEmail = `m3-other-${suffix}@test.local`;
    const createdVenueIds = [];
    const createdOrganizationIds = [];
    const createdUserIds = [];
    let jar;

    try {
      const passwordHash = await bcrypt.hash(password, 12);
      const consent = { consentAcceptedAt: new Date(), consentVersion: "e2e" };
      const client = await prisma.user.create({
        data: {
          email: clientEmail,
          name: "Клиент E2E",
          passwordHash,
          globalRole: "CLIENT",
          ...consent,
        },
        select: { id: true },
      });
      const outsider = await prisma.user.create({
        data: {
          email: outsiderEmail,
          name: "Другой клиент E2E",
          passwordHash,
          globalRole: "CLIENT",
          ...consent,
        },
        select: { id: true },
      });
      createdUserIds.push(client.id, outsider.id);

      const foreignOrganization = await prisma.organization.create({
        data: { name: `Чужая организация ${suffix}`, ownerUserId: outsider.id },
        select: { id: true },
      });
      createdOrganizationIds.push(foreignOrganization.id);
      const foreignVenue = await prisma.venue.create({
        data: {
          organizationId: foreignOrganization.id,
          name: `Чужое заведение ${suffix}`,
          slug: `foreign-${suffix}`,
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
      createdVenueIds.push(foreignVenue.id);

      jar = await login(clientEmail, password);

      const crossOriginCreate = await request(
        "/api/dashboard/organizations",
        {
          method: "POST",
          headers: {
            origin: "https://attacker.example",
            "content-type": "application/json",
          },
          body: JSON.stringify({ name: `CSRF ${suffix}`, inn: "" }),
        },
        jar,
      );
      assert.equal(crossOriginCreate.status, 403);

      const createOrganizationResponse = await request(
        "/api/dashboard/organizations",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: `Моя организация ${suffix}`, inn: "" }),
        },
        jar,
      );
      assert.equal(createOrganizationResponse.status, 201);
      let organization = (await createOrganizationResponse.json()).data;
      createdOrganizationIds.push(organization.id);

      const updateOrganizationResponse = await request(
        `/api/dashboard/organizations/${organization.id}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: `Изменённая организация ${suffix}`, inn: "1234567890" }),
        },
        jar,
      );
      assert.equal(updateOrganizationResponse.status, 200);
      organization = (await updateOrganizationResponse.json()).data;
      assert.equal(organization.inn, "1234567890");

      const initialSlug = `e2e-${suffix}`;
      const createVenueResponse = await request(
        "/api/dashboard/venues",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: `Моё заведение ${suffix}`,
            slug: initialSlug,
            organizationId: organization.id,
          }),
        },
        jar,
      );
      assert.equal(createVenueResponse.status, 201);
      const createdVenue = (await createVenueResponse.json()).data;
      createdVenueIds.push(createdVenue.id);

      const subscription = await prisma.subscription.findUnique({
        where: { venueId: createdVenue.id },
        select: { status: true, trialEndsAt: true },
      });
      assert.equal(subscription.status, "TRIAL");
      assert.ok(subscription.trialEndsAt.getTime() > Date.now() + 6 * 24 * 60 * 60 * 1000);
      assert.ok(subscription.trialEndsAt.getTime() < Date.now() + 8 * 24 * 60 * 60 * 1000);

      const dashboard = await request("/dashboard", {}, jar);
      assert.equal(dashboard.status, 200);
      const dashboardHtml = await dashboard.text();
      assert.ok(dashboardHtml.includes(`Моё заведение ${suffix}`));
      assert.ok(!dashboardHtml.includes(`Чужое заведение ${suffix}`));
      assert.ok(dashboardHtml.includes("Переключатель заведений"));
      const switchedDashboard = await request(
        `/dashboard?venueId=${encodeURIComponent(createdVenue.id)}`,
        {},
        jar,
      );
      assert.ok((await switchedDashboard.text()).includes(`/r/${initialSlug}`));

      const foreignQr = await request(
        `/api/dashboard/venues/${foreignVenue.id}/qr?format=png`,
        {},
        jar,
      );
      assert.ok([403, 404].includes(foreignQr.status));
      const foreignUpdate = await request(
        `/api/dashboard/venues/${foreignVenue.id}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({}),
        },
        jar,
      );
      assert.ok([403, 404].includes(foreignUpdate.status));

      const newSlug = `venue-${suffix}-updated`;
      const settings = {
        name: `Моё заведение ${suffix}`,
        slug: newSlug,
        organizationId: organization.id,
        theme: {
          backgroundColor: "#F4F1EA",
          textColor: "#1A1A1A",
          accentColor: "#B45309",
          logoKey: null,
          coverKey: null,
        },
        contacts: {
          address: "ул. Тестовая, 1",
          phone: "+7 (999) 123-45-67",
          workingHours: "пн-вс 10:00-22:00",
          wifiSsid: "Guest WiFi",
          wifiPassword: "guest-pass",
          telegram: "https://t.me/e2e",
          vk: "https://vk.com/e2e",
          whatsapp: "https://wa.me/79991234567",
          yandexMaps: "https://yandex.ru/maps/",
          twoGis: "https://2gis.ru/",
        },
      };
      const updateResponse = await request(
        `/api/dashboard/venues/${createdVenue.id}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(settings),
        },
        jar,
      );
      assert.equal(updateResponse.status, 200);

      const slugHistory = await prisma.slugHistory.findUnique({
        where: { oldSlug: initialSlug },
        select: { venueId: true },
      });
      assert.equal(slugHistory.venueId, createdVenue.id);

      const alias = `dan-${suffix}`;
      const aliasResponse = await request(
        `/api/dashboard/venues/${createdVenue.id}/aliases`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ slug: alias }),
        },
        jar,
      );
      assert.equal(aliasResponse.status, 201);

      const oldSlugRedirect = await request(`/r/${initialSlug}`);
      assert.equal(oldSlugRedirect.status, 301);
      assert.equal(
        new URL(oldSlugRedirect.headers.get("location"), baseUrl).pathname,
        `/r/${newSlug}`,
      );
      const aliasRedirect = await request(`/r/${alias}`);
      assert.equal(aliasRedirect.status, 301);
      assert.equal(
        new URL(aliasRedirect.headers.get("location"), baseUrl).pathname,
        `/r/${newSlug}`,
      );

      const savedSettingsResponse = await request(
        `/api/dashboard/venues/${createdVenue.id}`,
        {},
        jar,
      );
      assert.equal(savedSettingsResponse.status, 200);
      const savedSettings = (await savedSettingsResponse.json()).data;
      assert.equal(savedSettings.contacts.address, settings.contacts.address);
      assert.equal(savedSettings.contacts.wifiPassword, settings.contacts.wifiPassword);
      assert.equal(savedSettings.theme.backgroundColor, "#F4F1EA");

      const pngResponse = await request(
        `/api/dashboard/venues/${createdVenue.id}/qr?format=png`,
        {},
        jar,
      );
      assert.equal(pngResponse.status, 200);
      assert.equal(pngResponse.headers.get("content-type"), "image/png");
      assert.deepEqual(
        [...new Uint8Array(await pngResponse.arrayBuffer()).slice(0, 8)],
        [137, 80, 78, 71, 13, 10, 26, 10],
      );

      const svgResponse = await request(
        `/api/dashboard/venues/${createdVenue.id}/qr?format=svg`,
        {},
        jar,
      );
      assert.equal(svgResponse.status, 200);
      assert.match(await svgResponse.text(), /<svg\b/);

      const auditCount = await prisma.auditLog.count({
        where: {
          actorUserId: client.id,
          entityId: createdVenue.id,
          action: {
            in: [
              "VENUE_CREATED",
              "VENUE_SLUG_CHANGED",
              "VENUE_SETTINGS_UPDATED",
              "VENUE_ALIAS_ADDED",
            ],
          },
        },
      });
      assert.ok(auditCount >= 4);

      await t.test("organization with active venues cannot be archived", async () => {
        const archiveResponse = await request(
          `/api/dashboard/organizations/${organization.id}`,
          { method: "DELETE" },
          jar,
        );
        assert.equal(archiveResponse.status, 409);
      });

      const archiveVenueResponse = await request(
        `/api/dashboard/venues/${createdVenue.id}`,
        { method: "DELETE" },
        jar,
      );
      assert.equal(archiveVenueResponse.status, 204);

      const archiveOrganizationResponse = await request(
        `/api/dashboard/organizations/${organization.id}`,
        { method: "DELETE" },
        jar,
      );
      assert.equal(archiveOrganizationResponse.status, 204);
    } finally {
      if (createdVenueIds.length > 0) {
        await prisma.auditLog.deleteMany({ where: { entityId: { in: createdVenueIds } } });
        await prisma.venue.deleteMany({ where: { id: { in: createdVenueIds } } });
      }
      if (createdOrganizationIds.length > 0) {
        await prisma.organization.deleteMany({ where: { id: { in: createdOrganizationIds } } });
      }
      if (createdUserIds.length > 0) {
        await prisma.auditLog.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
      await prisma.$disconnect();
    }
  },
);
