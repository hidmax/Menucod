import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { chromium } from "playwright";

const baseUrl = process.env.E2E_BASE_URL;
const databaseUrl = process.env.DATABASE_URL;
const cronSecret = process.env.CRON_SECRET;
const skip = !baseUrl || !databaseUrl;
const browserPath = [
  process.env.CHROME_PATH,
  process.env.PROGRAMFILES &&
    path.join(process.env.PROGRAMFILES, "Google/Chrome/Application/chrome.exe"),
  process.env["PROGRAMFILES(X86)"] &&
    path.join(process.env["PROGRAMFILES(X86)"], "Microsoft/Edge/Application/msedge.exe"),
  chromium.executablePath(),
].find((candidate) => candidate && existsSync(candidate));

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
      // The production server may still be starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Application did not become ready at ${baseUrl}`);
}

function addCalendarMonths(start, months) {
  const result = new Date(start);
  const originalDay = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(originalDay, lastDay));
  return result;
}

test(
  "Module 6: OWNER billing, invoice confirmation, manual lifecycle and protected cron",
  { skip: skip ? "Set E2E_BASE_URL and DATABASE_URL to run the HTTP E2E suite." : false },
  async (t) => {
    await waitForApp();
    assert.ok(cronSecret, "Set CRON_SECRET to run the subscription cron regression tests.");
    const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    const suffix = randomUUID().replaceAll("-", "").slice(0, 10);
    const password = "ModuleSixPass123";
    const userIds = [];
    const organizationIds = [];
    const venueIds = [];
    const subscriptionIds = [];

    try {
      const passwordHash = await bcrypt.hash(password, 12);
      const consent = { consentAcceptedAt: new Date(), consentVersion: "e2e-module6" };
      const owner = await prisma.user.create({
        data: {
          email: `m6-owner-${suffix}@test.local`,
          name: "Владелец платформы E2E",
          passwordHash,
          globalRole: "OWNER",
          ...consent,
        },
        select: { id: true },
      });
      const client = await prisma.user.create({
        data: {
          email: `m6-client-${suffix}@test.local`,
          name: "Клиент биллинга E2E",
          passwordHash,
          globalRole: "CLIENT",
          ...consent,
        },
        select: { id: true },
      });
      const agent = await prisma.user.create({
        data: {
          email: `m6-agent-${suffix}@test.local`,
          name: "Агент биллинга E2E",
          passwordHash,
          globalRole: "AGENT",
          ...consent,
        },
        select: { id: true },
      });
      const partner = await prisma.user.create({
        data: {
          email: `m6-partner-${suffix}@test.local`,
          name: "Партнёр биллинга E2E",
          passwordHash,
          globalRole: "PARTNER",
          ...consent,
        },
        select: { id: true },
      });
      const manager = await prisma.user.create({
        data: {
          email: `m6-manager-${suffix}@test.local`,
          name: "Менеджер E2E",
          globalRole: "STAFF_MANAGER",
          passwordHash,
          ...consent,
        },
        select: { id: true },
      });
      userIds.push(owner.id, client.id, agent.id, partner.id, manager.id);

      const organization = await prisma.organization.create({
        data: { name: `Биллинговая организация ${suffix}`, ownerUserId: client.id },
        select: { id: true },
      });
      organizationIds.push(organization.id);

      const now = Date.now();
      const graceVenue = await prisma.venue.create({
        data: {
          organizationId: organization.id,
          name: `Grace заведение ${suffix}`,
          slug: `m6-grace-${suffix}`,
          subscription: {
            create: {
              status: "GRACE",
              plan: "MONTH",
              planCode: "MONTH",
              currentPeriodEnd: new Date(now - 24 * 60 * 60 * 1000),
              graceEndsAt: new Date(now + 24 * 60 * 60 * 1000),
            },
          },
        },
        select: { id: true, slug: true, subscription: { select: { id: true } } },
      });
      const suspendedVenue = await prisma.venue.create({
        data: {
          organizationId: organization.id,
          name: `Suspended заведение ${suffix}`,
          slug: `m6-suspended-${suffix}`,
          subscription: {
            create: {
              status: "SUSPENDED",
              plan: "MONTH",
              planCode: "MONTH",
              currentPeriodEnd: new Date(now - 30 * 24 * 60 * 60 * 1000),
            },
          },
          categories: {
            create: {
              name: `Основное ${suffix}`,
              sortOrder: 0,
              dishes: {
                create: {
                  name: `Блюдо после оплаты ${suffix}`,
                  basePriceKopecks: 75000,
                },
              },
            },
          },
        },
        select: { id: true, slug: true, subscription: { select: { id: true } } },
      });
      venueIds.push(graceVenue.id, suspendedVenue.id);
      subscriptionIds.push(graceVenue.subscription.id, suspendedVenue.subscription.id);
      await prisma.venueAccess.create({
        data: { venueId: graceVenue.id, userId: partner.id, role: "PARTNER_MANAGER" },
      });

      const ownerJar = await login(`m6-owner-${suffix}@test.local`, password);
      const clientJar = await login(`m6-client-${suffix}@test.local`, password);
      const agentJar = await login(`m6-agent-${suffix}@test.local`, password);
      const partnerJar = await login(`m6-partner-${suffix}@test.local`, password);
      const managerJar = await login(`m6-manager-${suffix}@test.local`, password);

      const ownerBillingPage = await request("/dashboard/billing", {}, ownerJar);
      assert.equal(ownerBillingPage.status, 200);
      const ownerBillingHtml = await ownerBillingPage.text();
      assert.ok(ownerBillingHtml.includes("Биллинг и подписки"));
      assert.ok(ownerBillingHtml.includes("Выставить счёт"));

      for (const jar of [clientJar, agentJar, partnerJar, managerJar]) {
        const page = await request("/dashboard/billing", {}, jar);
        assert.equal(page.status, 200);
        assert.ok((await page.text()).includes("Недостаточно прав"));

        const api = await request("/api/dashboard/billing/invoices", {}, jar);
        assert.equal(api.status, 403);
      }

      const clientDashboard = await request(
        `/dashboard?venueId=${encodeURIComponent(graceVenue.id)}`,
        {},
        clientJar,
      );
      assert.equal(clientDashboard.status, 200);
      const clientDashboardHtml = await clientDashboard.text();
      assert.ok(clientDashboardHtml.includes("Льготный период"));
      assert.ok(clientDashboardHtml.includes("Продлить подписку"));

      const createGraceInvoice = await request(
        "/api/dashboard/billing/invoices",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            venueId: graceVenue.id,
            plan: "MONTH",
            planCode: "MONTH",
            comment: `Продление ${suffix}`,
          }),
        },
        ownerJar,
      );
      assert.equal(createGraceInvoice.status, 201);
      const graceInvoice = (await createGraceInvoice.json()).data;
      assert.equal(graceInvoice.amountKopecks, 800_000);
      assert.equal(graceInvoice.status, "PENDING");
      assert.equal(graceInvoice.planCode, "MONTH");

      const clientDashboardWithInvoice = await request(
        `/dashboard?venueId=${encodeURIComponent(graceVenue.id)}`,
        {},
        clientJar,
      );
      const clientDashboardWithInvoiceHtml = await clientDashboardWithInvoice.text();
      assert.match(clientDashboardWithInvoiceHtml, /8[\s\u00a0]000\s*₽/);
      assert.ok(clientDashboardWithInvoiceHtml.includes("Ожидает оплаты"));
      for (const jar of [partnerJar, managerJar]) {
        const summary = await request(`/dashboard?venueId=${graceVenue.id}`, {}, jar);
        assert.equal(summary.status, 200);
        const html = await summary.text();
        assert.match(html, /Льготный период/);
        assert.doesNotMatch(html, /8[\s\u00a0]000\s*₽|Ожидает оплаты/);
      }

      await t.test(
        "opened dashboard navigation stays inside the viewport at 360px",
        {
          skip: browserPath ? false : "Set CHROME_PATH or install Chromium/Edge",
        },
        async () => {
          const browser = await chromium.launch({ executablePath: browserPath });
          try {
            const page = await browser.newPage({ viewport: { width: 360, height: 900 } });
            await page.goto(new URL("/login", baseUrl).toString());
            await page.getByLabel("Email").fill(`m6-owner-${suffix}@test.local`);
            await page.getByLabel("Пароль").fill(password);
            await page.getByRole("button", { name: "Войти", exact: true }).click();
            await page.waitForURL("**/dashboard");
            const menu = page.locator("#quick-menu");
            await page.getByRole("button", { name: "Быстрое меню" }).click();
            await menu.waitFor({ state: "visible" });
            await page.waitForFunction(
              () => document.getElementById("quick-menu").getBoundingClientRect().left >= 0,
            );
            const metrics = await menu.evaluate((node) => ({
              left: node.getBoundingClientRect().left,
              right: node.getBoundingClientRect().right,
              width: window.innerWidth,
              contentWidth: document.documentElement.scrollWidth,
            }));
            assert.ok(metrics.left >= 0 && metrics.right <= metrics.width, JSON.stringify(metrics));
            assert.ok(metrics.contentWidth <= metrics.width, JSON.stringify(metrics));
            await menu.getByRole("link", { name: "Биллинг" }).click();
            await page.getByRole("heading", { name: "Биллинг и подписки" }).waitFor();
          } finally {
            await browser.close();
          }
        },
      );

      const confirmGraceAttempt = () =>
        request(
          `/api/dashboard/billing/invoices/${encodeURIComponent(graceInvoice.id)}/confirm`,
          { method: "POST" },
          ownerJar,
        );
      const duplicateConfirm = await Promise.all([confirmGraceAttempt(), confirmGraceAttempt()]);
      assert.deepEqual(duplicateConfirm.map(({ status }) => status).sort(), [200, 409]);
      const confirmGrace = duplicateConfirm.find(({ status }) => status === 200);
      const confirmedGrace = (await confirmGrace.json()).data;
      assert.equal(confirmedGrace.subscription.status, "ACTIVE");
      const graceSubscription = await prisma.subscription.findUniqueOrThrow({
        where: { venueId: graceVenue.id },
      });
      assert.equal(graceSubscription.status, "ACTIVE");
      assert.equal(graceSubscription.graceEndsAt, null);
      assert.ok(graceSubscription.currentPeriodEnd.getTime() > Date.now());
      const graceInvoiceRow = await prisma.invoice.findUniqueOrThrow({
        where: { id: graceInvoice.id },
      });
      assert.equal(graceInvoiceRow.status, "PAID");
      assert.equal(graceInvoiceRow.confirmedByUserId, owner.id);
      assert.ok(graceInvoiceRow.paidAt);
      assert.ok(await prisma.payment.findUnique({ where: { invoiceId: graceInvoice.id } }));
      assert.equal(
        await prisma.auditLog.count({
          where: {
            action: "INVOICE_MARKED_PAID",
            entityType: "Invoice",
            entityId: graceInvoice.id,
          },
        }),
        1,
      );

      const repeatedConfirm = await request(
        `/api/dashboard/billing/invoices/${encodeURIComponent(graceInvoice.id)}/confirm`,
        { method: "POST" },
        ownerJar,
      );
      assert.equal(repeatedConfirm.status, 409);

      const suspendedMenuBefore = await request(`/r/${suspendedVenue.slug}`);
      assert.equal(suspendedMenuBefore.status, 200);
      assert.ok((await suspendedMenuBefore.text()).includes("Меню временно недоступно"));

      const createSuspendedInvoice = await request(
        "/api/dashboard/billing/invoices",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            venueId: suspendedVenue.id,
            plan: "YEAR",
            planCode: "YEAR",
          }),
        },
        ownerJar,
      );
      assert.equal(createSuspendedInvoice.status, 201);
      const suspendedInvoice = (await createSuspendedInvoice.json()).data;
      assert.equal(suspendedInvoice.amountKopecks, 9_000_000);

      const confirmSuspended = await request(
        `/api/dashboard/billing/invoices/${encodeURIComponent(suspendedInvoice.id)}/confirm`,
        { method: "POST" },
        ownerJar,
      );
      assert.equal(confirmSuspended.status, 200);
      const suspendedMenuAfter = await request(`/r/${suspendedVenue.slug}`);
      assert.equal(suspendedMenuAfter.status, 200);
      assert.ok((await suspendedMenuAfter.text()).includes(`Блюдо после оплаты ${suffix}`));

      const futureEnd = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
      const renewalVenue = await prisma.venue.create({
        data: {
          organizationId: organization.id,
          name: `Продление заранее ${suffix}`,
          slug: `m6-renewal-${suffix}`,
          subscription: {
            create: {
              status: "ACTIVE",
              plan: "MONTH",
              planCode: "MONTH",
              currentPeriodEnd: futureEnd,
            },
          },
        },
        select: { id: true, subscription: { select: { id: true } } },
      });
      venueIds.push(renewalVenue.id);
      subscriptionIds.push(renewalVenue.subscription.id);

      const createQuarterInvoice = await request(
        "/api/dashboard/billing/invoices",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            venueId: renewalVenue.id,
            plan: "QUARTER",
            planCode: "QUARTER",
          }),
        },
        ownerJar,
      );
      assert.equal(createQuarterInvoice.status, 201);
      const quarterInvoice = (await createQuarterInvoice.json()).data;
      assert.equal(quarterInvoice.amountKopecks, 2_400_000);
      const confirmQuarter = await request(
        `/api/dashboard/billing/invoices/${encodeURIComponent(quarterInvoice.id)}/confirm`,
        { method: "POST" },
        ownerJar,
      );
      assert.equal(confirmQuarter.status, 200);
      const renewed = await prisma.subscription.findUniqueOrThrow({
        where: { venueId: renewalVenue.id },
      });
      assert.equal(renewed.status, "ACTIVE");
      assert.equal(
        renewed.currentPeriodEnd.toISOString(),
        addCalendarMonths(futureEnd, 3).toISOString(),
      );

      const extend = (venueId, days) =>
        request(
          `/api/dashboard/billing/subscriptions/${venueId}`,
          {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: "extendAccess", days }),
          },
          ownerJar,
        );
      const simultaneous = await Promise.all([
        extend(renewalVenue.id, 2),
        extend(renewalVenue.id, 3),
      ]);
      assert.deepEqual(
        simultaneous.map(({ status }) => status),
        [200, 200],
      );
      const afterBoth = await prisma.subscription.findUniqueOrThrow({
        where: { venueId: renewalVenue.id },
      });
      assert.equal(
        afterBoth.currentPeriodEnd.getTime(),
        renewed.currentPeriodEnd.getTime() + 5 * 86_400_000,
      );
      assert.equal(
        await prisma.auditLog.count({
          where: {
            action: "SUBSCRIPTION_MANUALLY_ADJUSTED",
            entityId: renewalVenue.subscription.id,
          },
        }),
        2,
      );

      const suspendManual = await request(
        `/api/dashboard/billing/subscriptions/${encodeURIComponent(suspendedVenue.id)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "forceStatus", status: "SUSPENDED" }),
        },
        ownerJar,
      );
      assert.equal(suspendManual.status, 200);
      assert.equal(
        (await prisma.subscription.findUniqueOrThrow({ where: { venueId: suspendedVenue.id } }))
          .status,
        "SUSPENDED",
      );
      const suspendedAgain = await request(`/r/${suspendedVenue.slug}`);
      assert.ok((await suspendedAgain.text()).includes("Меню временно недоступно"));

      const activateManual = await request(
        `/api/dashboard/billing/subscriptions/${encodeURIComponent(suspendedVenue.id)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "forceStatus", status: "ACTIVE", days: 30 }),
        },
        ownerJar,
      );
      assert.equal(activateManual.status, 200);
      const activated = await prisma.subscription.findUniqueOrThrow({
        where: { venueId: suspendedVenue.id },
      });
      assert.equal(activated.status, "ACTIVE");
      assert.ok(activated.currentPeriodEnd.getTime() > Date.now());

      const extendAccess = await request(
        `/api/dashboard/billing/subscriptions/${encodeURIComponent(suspendedVenue.id)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "extendAccess", days: 10 }),
        },
        ownerJar,
      );
      assert.equal(extendAccess.status, 200);
      const extended = await prisma.subscription.findUniqueOrThrow({
        where: { venueId: suspendedVenue.id },
      });
      assert.equal(extended.status, "ACTIVE");
      assert.ok(extended.currentPeriodEnd.getTime() > activated.currentPeriodEnd.getTime());

      const extendTrial = await request(
        `/api/dashboard/billing/subscriptions/${encodeURIComponent(suspendedVenue.id)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "extendTrial", days: 3 }),
        },
        ownerJar,
      );
      assert.equal(extendTrial.status, 200);
      const trialAgain = await prisma.subscription.findUniqueOrThrow({
        where: { venueId: suspendedVenue.id },
      });
      assert.equal(trialAgain.status, "TRIAL");
      assert.ok(trialAgain.trialEndsAt.getTime() > Date.now());
      const manualAudit = await prisma.auditLog.count({
        where: {
          action: "SUBSCRIPTION_MANUALLY_ADJUSTED",
          entityType: "Subscription",
          entityId: suspendedVenue.subscription.id,
        },
      });
      assert.ok(manualAudit >= 3);

      if (cronSecret) {
        const trialEnd = new Date(Date.now() - 60 * 60 * 1000);
        const cronTrialVenue = await prisma.venue.create({
          data: {
            organizationId: organization.id,
            name: `Cron trial ${suffix}`,
            slug: `m6-cron-trial-${suffix}`,
            subscription: {
              create: {
                status: "TRIAL",
                plan: "MONTH",
                planCode: "MONTH",
                trialEndsAt: trialEnd,
              },
            },
          },
          select: { id: true, subscription: { select: { id: true } } },
        });
        const cronGraceVenue = await prisma.venue.create({
          data: {
            organizationId: organization.id,
            name: `Cron grace ${suffix}`,
            slug: `m6-cron-grace-${suffix}`,
            subscription: {
              create: {
                status: "GRACE",
                plan: "MONTH",
                planCode: "MONTH",
                currentPeriodEnd: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
                graceEndsAt: new Date(Date.now() - 60 * 60 * 1000),
              },
            },
          },
          select: { id: true, subscription: { select: { id: true } } },
        });
        venueIds.push(cronTrialVenue.id, cronGraceVenue.id);
        const cronTrialId = cronTrialVenue.subscription.id;
        const cronGraceId = cronGraceVenue.subscription.id;
        subscriptionIds.push(cronTrialId, cronGraceId);
        const overdue = await prisma.venue.create({
          data: {
            organizationId: organization.id,
            name: `Cron overdue ${suffix}`,
            slug: `m6-overdue-${suffix}`,
            subscription: {
              create: {
                status: "ACTIVE",
                currentPeriodEnd: new Date(Date.now() - 10 * 86_400_000),
              },
            },
          },
          select: { id: true, subscription: { select: { id: true } } },
        });
        venueIds.push(overdue.id);
        subscriptionIds.push(overdue.subscription.id);

        const wrongToken = await request("/api/cron/subscriptions", {
          method: "POST",
          headers: { authorization: `Bearer wrong-${suffix}` },
        });
        assert.equal(wrongToken.status, 401);

        const missingToken = await request("/api/cron/subscriptions", { method: "POST" });
        assert.equal(missingToken.status, 401);

        const validCron = await request("/api/cron/subscriptions", {
          method: "POST",
          headers: { authorization: `Bearer ${cronSecret}` },
        });
        assert.equal(validCron.status, 200);
        const cronResult = await validCron.json();
        assert.ok(cronResult.movedToGrace >= 2);
        assert.ok(cronResult.movedToSuspended >= 2);
        assert.ok(!Number.isNaN(Date.parse(cronResult.processedAt)));

        const transitionedTrial = await prisma.subscription.findUniqueOrThrow({
          where: { id: cronTrialId },
        });
        assert.equal(transitionedTrial.status, "GRACE");
        assert.equal(
          transitionedTrial.graceEndsAt.toISOString(),
          new Date(trialEnd.getTime() + 5 * 86_400_000).toISOString(),
        );
        const transitionedGrace = await prisma.subscription.findUniqueOrThrow({
          where: { id: cronGraceId },
        });
        assert.equal(transitionedGrace.status, "SUSPENDED");
        assert.equal(transitionedGrace.graceEndsAt, null);
        assert.equal(
          (await prisma.subscription.findUniqueOrThrow({ where: { id: overdue.subscription.id } }))
            .status,
          "SUSPENDED",
        );

        const trialAudit = await prisma.auditLog.count({
          where: {
            action: "SUBSCRIPTION_TRIAL_TO_GRACE",
            entityType: "Subscription",
            entityId: cronTrialId,
          },
        });
        const graceAudit = await prisma.auditLog.count({
          where: {
            action: "SUBSCRIPTION_GRACE_TO_SUSPENDED",
            entityType: "Subscription",
            entityId: cronGraceId,
          },
        });
        assert.equal(trialAudit, 1);
        assert.equal(graceAudit, 1);
        const overdueEvents = () =>
          prisma.auditLog.findMany({
            where: { entityType: "Subscription", entityId: overdue.subscription.id },
            select: { action: true },
            orderBy: { action: "asc" },
          });
        const expectedEvents = [
          { action: "SUBSCRIPTION_ACTIVE_TO_GRACE" },
          { action: "SUBSCRIPTION_GRACE_TO_SUSPENDED" },
        ];
        assert.deepEqual(await overdueEvents(), expectedEvents);

        // An ACTIVE row that is renewed around the cron pass must stay ACTIVE afterwards.
        await prisma.subscription.update({
          where: { venueId: renewalVenue.id },
          data: { currentPeriodEnd: new Date(Date.now() - 60 * 1000) },
        });
        const [racingCron, racingRenewal] = await Promise.all([
          request("/api/cron/subscriptions", {
            method: "POST",
            headers: { authorization: `Bearer ${cronSecret}` },
          }),
          extend(renewalVenue.id, 7),
        ]);
        assert.deepEqual([racingCron.status, racingRenewal.status], [200, 200]);
        const afterRace = await prisma.subscription.findUniqueOrThrow({
          where: { venueId: renewalVenue.id },
        });
        assert.equal(afterRace.status, "ACTIVE");
        assert.equal(afterRace.graceEndsAt, null);
        assert.ok(afterRace.currentPeriodEnd.getTime() > Date.now() + 6 * 86_400_000);

        const secondCron = await request("/api/cron/subscriptions", {
          method: "POST",
          headers: { authorization: `Bearer ${cronSecret}` },
        });
        assert.equal(secondCron.status, 200);
        await secondCron.json();
        assert.deepEqual(await overdueEvents(), expectedEvents);
        assert.equal(
          (await prisma.subscription.findUniqueOrThrow({ where: { id: cronTrialId } })).status,
          "GRACE",
        );
        assert.equal(
          (await prisma.subscription.findUniqueOrThrow({ where: { id: cronGraceId } })).status,
          "SUSPENDED",
        );
        assert.equal(
          await prisma.auditLog.count({
            where: {
              action: "SUBSCRIPTION_TRIAL_TO_GRACE",
              entityType: "Subscription",
              entityId: cronTrialId,
            },
          }),
          1,
        );
      }

      await t.test("server pagination does not hide old pending invoices", async () => {
        const slug = `m6-renewal-${suffix}`;
        const invoices = await prisma.invoice.createManyAndReturn({
          data: [
            {
              venueId: renewalVenue.id,
              plan: "MONTH",
              amountKopecks: 723_451,
              status: "PENDING",
              issuedAt: new Date(now - 60 * 86_400_000),
            },
            ...Array.from({ length: 26 }, (_, i) => ({
              venueId: renewalVenue.id,
              plan: "MONTH",
              amountKopecks: 800_000,
              status: "PAID",
              issuedAt: new Date(now + i),
            })),
          ],
          select: { id: true, status: true },
        });
        const pendingId = invoices.find(({ status }) => status === "PENDING").id;
        const all = await request(
          `/api/dashboard/billing/invoices?q=${slug}&status=ACTIVE`,
          {},
          ownerJar,
        );
        const first = await all.json();
        assert.equal(first.data.length, 25);
        assert.equal(first.pagination.pages, 2);
        assert.ok(!first.data.some(({ id }) => id === pendingId));
        const next = await request(
          `/api/dashboard/billing/invoices?q=${slug}&status=ACTIVE&page=2`,
          {},
          ownerJar,
        );
        assert.ok((await next.json()).data.some(({ id }) => id === pendingId));
        const filtered = await request(
          `/api/dashboard/billing/invoices?q=${slug}&status=ACTIVE&invoices=pending`,
          {},
          ownerJar,
        );
        assert.deepEqual(
          (await filtered.json()).data.map(({ id }) => id),
          [pendingId],
        );
      });

      await t.test(
        "the venue list is paginated and an older venue remains searchable",
        async () => {
          const prefix = `m6-list-${suffix}`;
          const older = `${prefix}-00`;
          const fixtures = await prisma.venue.createManyAndReturn({
            data: Array.from({ length: 27 }, (_, index) => ({
              organizationId: organization.id,
              name: `${prefix}-${String(index).padStart(2, "0")}`,
              slug: `${prefix}-${String(index).padStart(2, "0")}`,
              createdAt: new Date(now + index),
            })),
            select: { id: true },
          });
          venueIds.push(...fixtures.map(({ id }) => id));
          const first = await request(`/api/dashboard/venues?q=${prefix}`, {}, clientJar);
          const firstPage = await first.json();
          assert.equal(firstPage.data.length, 25);
          assert.equal(firstPage.pagination.total, 27);
          assert.ok(!firstPage.data.some(({ slug }) => slug === older));
          const next = await request(`/api/dashboard/venues?q=${prefix}&page=2`, {}, clientJar);
          assert.ok((await next.json()).data.some(({ slug }) => slug === older));
          const search = await request(`/dashboard?q=${older}`, {}, clientJar);
          assert.match(await search.text(), new RegExp(`<code>/r/(?:<!-- -->)?${older}</code>`));
        },
      );
    } finally {
      if (venueIds.length) {
        const invoices = await prisma.invoice.findMany({
          where: { venueId: { in: venueIds } },
          select: { id: true },
        });
        const invoiceIds = invoices.map(({ id }) => id);
        if (invoiceIds.length) {
          await prisma.payment.deleteMany({ where: { invoiceId: { in: invoiceIds } } });
          await prisma.invoice.deleteMany({ where: { id: { in: invoiceIds } } });
        }
        if (subscriptionIds.length) {
          await prisma.auditLog.deleteMany({
            where: {
              OR: [
                { entityType: "Subscription", entityId: { in: subscriptionIds } },
                { entityType: "Invoice", entityId: { in: invoiceIds } },
              ],
            },
          });
        }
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
