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

  hasSession() {
    return (
      this.values.has("authjs.session-token") || this.values.has("__Secure-authjs.session-token")
    );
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

async function tryLogin(email, password) {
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
  return jar.hasSession() ? jar : null;
}

async function login(email, password) {
  const jar = await tryLogin(email, password);
  assert.ok(jar, `Login failed for ${email}`);
  return jar;
}

async function waitForApp() {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(new URL("/privacy", baseUrl));
      if (response.ok) return;
    } catch {
      // The production server may still be starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Application did not become ready at ${baseUrl}`);
}

const jsonRequest = (method, body) => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

test(
  "Module 7: OWNER manages platform managers (STAFF_MANAGER) and their access",
  { skip: skip ? "Set E2E_BASE_URL and DATABASE_URL to run the HTTP E2E suite." : false },
  async () => {
    await waitForApp();
    const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    const suffix = randomUUID().replaceAll("-", "").slice(0, 10);
    const password = "ModuleSevenPass123";
    const userIds = [];
    const organizationIds = [];
    const venueIds = [];

    try {
      const passwordHash = await bcrypt.hash(password, 12);
      const consent = { consentAcceptedAt: new Date(), consentVersion: "e2e-module7" };
      const owner = await prisma.user.create({
        data: {
          email: `m7-owner-${suffix}@test.local`,
          name: "Владелец платформы E2E",
          passwordHash,
          globalRole: "OWNER",
          ...consent,
        },
        select: { id: true },
      });
      const client = await prisma.user.create({
        data: {
          email: `m7-client-${suffix}@test.local`,
          name: "Клиент E2E",
          passwordHash,
          globalRole: "CLIENT",
          ...consent,
        },
        select: { id: true },
      });
      userIds.push(owner.id, client.id);

      const organization = await prisma.organization.create({
        data: { name: `Организация менеджера ${suffix}`, ownerUserId: client.id },
        select: { id: true },
      });
      organizationIds.push(organization.id);
      const venue = await prisma.venue.create({
        data: {
          organizationId: organization.id,
          name: `Заведение менеджера ${suffix}`,
          slug: `m7-venue-${suffix}`,
          subscription: {
            create: {
              status: "ACTIVE",
              plan: "MONTH",
              planCode: "MONTH",
              currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
            },
          },
        },
        select: { id: true, slug: true },
      });
      venueIds.push(venue.id);

      const ownerJar = await login(`m7-owner-${suffix}@test.local`, password);
      const clientJar = await login(`m7-client-${suffix}@test.local`, password);

      const ownerPage = await request("/dashboard/staff", {}, ownerJar);
      assert.equal(ownerPage.status, 200);
      assert.ok((await ownerPage.text()).includes("Менеджеры платформы"));
      const clientPage = await request("/dashboard/staff", {}, clientJar);
      assert.equal(clientPage.status, 200);
      assert.ok((await clientPage.text()).includes("Раздел доступен только владельцу платформы."));

      const managerEmail = `M7-Manager-${suffix}@Test.Local`;
      const managerEmailLower = managerEmail.toLowerCase();
      const firstPassword = "ManagerFirst2026";
      const created = await request(
        "/api/dashboard/staff",
        jsonRequest("POST", {
          name: "Менеджер платформы E2E",
          email: managerEmail,
          password: firstPassword,
        }),
        ownerJar,
      );
      assert.equal(created.status, 201);
      const manager = (await created.json()).data;
      userIds.push(manager.id);
      assert.equal(manager.email, managerEmailLower);
      assert.equal(manager.deletedAt, null);
      assert.ok(!("passwordHash" in manager));
      const managerRow = await prisma.user.findUniqueOrThrow({ where: { id: manager.id } });
      assert.equal(managerRow.globalRole, "STAFF_MANAGER");
      assert.equal(managerRow.consentAcceptedAt, null);
      assert.ok(await bcrypt.compare(firstPassword, managerRow.passwordHash));
      const createdAudit = await prisma.auditLog.findMany({
        where: { action: "STAFF_CREATED", entityType: "User", entityId: manager.id },
      });
      assert.equal(createdAudit.length, 1);
      assert.ok(!JSON.stringify(createdAudit[0].payloadJson).includes(firstPassword));

      const duplicate = await request(
        "/api/dashboard/staff",
        jsonRequest("POST", {
          name: "Дубликат",
          email: managerEmailLower,
          password: firstPassword,
        }),
        ownerJar,
      );
      assert.equal(duplicate.status, 409);
      const weakPassword = await request(
        "/api/dashboard/staff",
        jsonRequest("POST", {
          name: "Слабый пароль",
          email: `m7-weak-${suffix}@test.local`,
          password: "short1",
        }),
        ownerJar,
      );
      assert.equal(weakPassword.status, 400);

      const list = await request("/api/dashboard/staff", {}, ownerJar);
      assert.equal(list.status, 200);
      assert.ok((await list.json()).data.some(({ id }) => id === manager.id));

      for (const [name, jar] of [
        ["client", clientJar],
        ["anonymous", new CookieJar()],
      ]) {
        const expected = name === "anonymous" ? 401 : 403;
        const getList = await request("/api/dashboard/staff", {}, jar);
        assert.equal(getList.status, expected, `${name} GET /api/dashboard/staff`);
        const post = await request(
          "/api/dashboard/staff",
          jsonRequest("POST", {
            name: "Чужой менеджер",
            email: `m7-forbidden-${suffix}@test.local`,
            password: firstPassword,
          }),
          jar,
        );
        assert.equal(post.status, expected, `${name} POST /api/dashboard/staff`);
        const patch = await request(
          `/api/dashboard/staff/${manager.id}`,
          jsonRequest("PATCH", { action: "deactivate" }),
          jar,
        );
        assert.equal(patch.status, expected, `${name} PATCH /api/dashboard/staff/{id}`);
      }
      assert.equal(
        await prisma.user.count({ where: { email: `m7-forbidden-${suffix}@test.local` } }),
        0,
      );

      for (const targetId of [owner.id, client.id]) {
        const foreign = await request(
          `/api/dashboard/staff/${targetId}`,
          jsonRequest("PATCH", { action: "deactivate" }),
          ownerJar,
        );
        assert.equal(foreign.status, 404);
      }
      assert.equal(
        (await prisma.user.findUniqueOrThrow({ where: { id: client.id } })).deletedAt,
        null,
      );

      const managerJar = await login(managerEmailLower, firstPassword);

      const managerForbiddenStaff = await request("/api/dashboard/staff", {}, managerJar);
      assert.equal(managerForbiddenStaff.status, 403);

      const venues = await request(
        `/api/dashboard/venues?q=${encodeURIComponent(venue.slug)}`,
        {},
        managerJar,
      );
      assert.equal(venues.status, 200);
      assert.ok((await venues.json()).data.some(({ id }) => id === venue.id));

      const dishes = await request(`/api/dashboard/venues/${venue.id}/dishes`, {}, managerJar);
      assert.equal(dishes.status, 200);
      const settings = await request(`/api/dashboard/venues/${venue.id}`, {}, managerJar);
      assert.equal(settings.status, 403);
      const invoices = await request("/api/dashboard/billing/invoices", {}, managerJar);
      assert.equal(invoices.status, 403);

      const updated = await request(
        `/api/dashboard/staff/${manager.id}`,
        jsonRequest("PATCH", {
          action: "update",
          name: "Менеджер переименован",
          email: managerEmailLower,
        }),
        ownerJar,
      );
      assert.equal(updated.status, 200);
      assert.equal((await updated.json()).data.name, "Менеджер переименован");
      assert.equal(
        await prisma.auditLog.count({
          where: { action: "STAFF_UPDATED", entityType: "User", entityId: manager.id },
        }),
        1,
      );

      const secondPassword = "ManagerSecond2026";
      const reset = await request(
        `/api/dashboard/staff/${manager.id}`,
        jsonRequest("PATCH", { action: "resetPassword", password: secondPassword }),
        ownerJar,
      );
      assert.equal(reset.status, 200);
      const afterReset = await prisma.user.findUniqueOrThrow({ where: { id: manager.id } });
      assert.equal(afterReset.sessionVersion, managerRow.sessionVersion + 1);
      assert.ok(afterReset.passwordChangedAt);
      const resetAudit = await prisma.auditLog.findMany({
        where: { action: "STAFF_PASSWORD_RESET", entityType: "User", entityId: manager.id },
      });
      assert.equal(resetAudit.length, 1);
      assert.ok(!JSON.stringify(resetAudit[0].payloadJson ?? {}).includes(secondPassword));
      assert.equal(
        (await request(`/api/dashboard/venues/${venue.id}/dishes`, {}, managerJar)).status,
        401,
      );
      assert.equal(await tryLogin(managerEmailLower, firstPassword), null);
      const secondJar = await login(managerEmailLower, secondPassword);
      assert.equal(
        (await request(`/api/dashboard/venues/${venue.id}/dishes`, {}, secondJar)).status,
        200,
      );

      const deactivated = await request(
        `/api/dashboard/staff/${manager.id}`,
        jsonRequest("PATCH", { action: "deactivate" }),
        ownerJar,
      );
      assert.equal(deactivated.status, 200);
      assert.ok((await deactivated.json()).data.deletedAt);
      assert.equal(await tryLogin(managerEmailLower, secondPassword), null);
      assert.equal(
        (await request(`/api/dashboard/venues/${venue.id}/dishes`, {}, secondJar)).status,
        401,
      );
      const listWithDisabled = await (await request("/api/dashboard/staff", {}, ownerJar)).json();
      assert.ok(listWithDisabled.data.some(({ id, deletedAt }) => id === manager.id && deletedAt));

      const restored = await request(
        `/api/dashboard/staff/${manager.id}`,
        jsonRequest("PATCH", { action: "restore" }),
        ownerJar,
      );
      assert.equal(restored.status, 200);
      assert.equal((await restored.json()).data.deletedAt, null);
      const restoredJar = await login(managerEmailLower, secondPassword);
      assert.equal(
        (await request(`/api/dashboard/venues/${venue.id}/dishes`, {}, restoredJar)).status,
        200,
      );

      for (const action of ["STAFF_DEACTIVATED", "STAFF_RESTORED"]) {
        assert.equal(
          await prisma.auditLog.count({
            where: { action, entityType: "User", entityId: manager.id },
          }),
          1,
        );
      }
    } finally {
      if (userIds.length) {
        await prisma.auditLog.deleteMany({
          where: {
            OR: [
              { entityType: "User", entityId: { in: userIds } },
              { actorUserId: { in: userIds } },
            ],
          },
        });
      }
      if (venueIds.length) {
        await prisma.venue.deleteMany({ where: { id: { in: venueIds } } });
      }
      if (organizationIds.length) {
        await prisma.organization.deleteMany({ where: { id: { in: organizationIds } } });
      }
      if (userIds.length) {
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
      await prisma.$disconnect();
    }
  },
);
