import assert from "node:assert/strict";
import { mock, test } from "node:test";

import { InMemorySlugCache, SLUG_NOT_FOUND, SLUG_CACHE_TTL_MS } from "./cache";
import {
  _getStatsForTests,
  _resetStatsForTests,
  invalidateAll,
  invalidateSlug,
  resolvePublicProxyRoute,
  resolveSlug,
  type SlugLookupDb,
} from "./resolver";

function historicalRow(currentSlug: string, deletedAt = false, orgDeleted = false) {
  return {
    venue: {
      slug: currentSlug,
      deletedAt: deletedAt ? new Date() : null,
      organization: { deletedAt: orgDeleted ? new Date() : null },
    },
  };
}

function fakeDb() {
  return {
    venue: { findUnique: mock.fn(async () => null) },
    slugHistory: { findUnique: mock.fn(async () => null) },
  } as unknown as SlugLookupDb & {
    venue: { findUnique: ReturnType<typeof mock.fn> };
    slugHistory: { findUnique: ReturnType<typeof mock.fn> };
  };
}

function liveVenue() {
  return { id: "v1", deletedAt: null, organization: { deletedAt: null } };
}

test.beforeEach(() => {
  _resetStatsForTests();
});

test("resolveSlug: промах кэша → один запрос в БД → запись в кэш с TTL 1 час", async () => {
  const db = fakeDb();
  db.slugHistory.findUnique.mock.mockImplementation(async () => historicalRow("old-venue"));
  const store = new InMemorySlugCache();

  const result = await resolveSlug("new-venue", db, store);

  assert.deepEqual(result, { currentSlug: "old-venue" });
  assert.equal(db.slugHistory.findUnique.mock.callCount(), 1);
  assert.equal(await store.get("slug_history:new-venue"), "old-venue");
  const stats = _getStatsForTests();
  assert.equal(stats.miss, 1);
  assert.equal(stats.hit, 0);
});

test("resolveSlug: попадание в кэш → БД не вызывается", async () => {
  const db = fakeDb();
  const store = new InMemorySlugCache();
  await store.set("slug_history:new-venue", "old-venue", SLUG_CACHE_TTL_MS);

  const result = await resolveSlug("new-venue", db, store);

  assert.deepEqual(result, { currentSlug: "old-venue" });
  assert.equal(db.slugHistory.findUnique.mock.callCount(), 0);
  const stats = _getStatsForTests();
  assert.equal(stats.hit, 1);
  assert.equal(stats.miss, 0);
});

test("resolveSlug: «не найден» кэшируется с коротким TTL, повторный запрос не идёт в БД", async () => {
  const db = fakeDb();
  const store = new InMemorySlugCache();

  const first = await resolveSlug("nope", db, store);
  const second = await resolveSlug("nope", db, store);

  assert.equal(first, null);
  assert.equal(second, null);
  assert.equal(db.slugHistory.findUnique.mock.callCount(), 1);
  assert.equal(await store.get("slug_history:nope"), SLUG_NOT_FOUND);
});

test("resolveSlug: устаревшая запись с удалённым заведением кэшируется как «не найден»", async () => {
  const db = fakeDb();
  db.slugHistory.findUnique.mock.mockImplementation(async () => historicalRow("gone", true));
  const store = new InMemorySlugCache();

  const result = await resolveSlug("old-gone", db, store);

  assert.equal(result, null);
  assert.equal(await store.get("slug_history:old-gone"), SLUG_NOT_FOUND);
});

test("resolveSlug: запись, где актуальный slug совпадает с входным, не даёт редирект-петлю", async () => {
  const db = fakeDb();
  db.slugHistory.findUnique.mock.mockImplementation(async () => historicalRow("new-venue"));
  const store = new InMemorySlugCache();

  const result = await resolveSlug("new-venue", db, store);

  assert.equal(result, null);
  assert.equal(await store.get("slug_history:new-venue"), SLUG_NOT_FOUND);
});

test("resolveSlug: ошибка кэша на чтении → fallback в БД, warn и error-счётчик", async (t) => {
  const db = fakeDb();
  db.slugHistory.findUnique.mock.mockImplementation(async () => historicalRow("old-venue"));
  const store = new InMemorySlugCache();
  const errorSpy = t.mock.method(console, "error", () => {});
  store.get = async () => {
    throw new Error("connection refused");
  };

  const result = await resolveSlug("new-venue", db, store);

  assert.deepEqual(result, { currentSlug: "old-venue" });
  assert.equal(db.slugHistory.findUnique.mock.callCount(), 1);
  assert.equal(_getStatsForTests().error, 1);
  assert.ok(errorSpy.mock.callCount() >= 1);
});

test("resolveSlug: ошибка кэша на записи не роняет результат", async (t) => {
  const db = fakeDb();
  db.slugHistory.findUnique.mock.mockImplementation(async () => historicalRow("old-venue"));
  const store = new InMemorySlugCache();
  const errorSpy = t.mock.method(console, "error", () => {});
  store.set = async () => {
    throw new Error("timeout");
  };

  const result = await resolveSlug("new-venue", db, store);

  assert.deepEqual(result, { currentSlug: "old-venue" });
  assert.ok(errorSpy.mock.callCount() >= 1);
});

test("invalidateSlug удаляет правильный ключ, не трогая соседние", async () => {
  const store = new InMemorySlugCache();
  await store.set("slug_history:new-venue", "old-venue");
  await store.set("slug_history:other", "somewhere");

  await invalidateSlug("new-venue", store);

  assert.equal(await store.get("slug_history:new-venue"), undefined);
  assert.equal(await store.get("slug_history:other"), "somewhere");
});

test("invalidateAll очищает все ключи кэша", async () => {
  const store = new InMemorySlugCache();
  await store.set("slug_history:new-venue", "old-venue");
  await store.set("slug_history:other", "somewhere");

  await invalidateAll(store);

  assert.equal(await store.get("slug_history:new-venue"), undefined);
  assert.equal(await store.get("slug_history:other"), undefined);
});

test("proxy-роут: прямой slug → render, slug_history и кэш не трогаются", async () => {
  const db = fakeDb();
  db.venue.findUnique.mock.mockImplementation(async () => liveVenue());
  const store = new InMemorySlugCache();

  const decision = await resolvePublicProxyRoute("live-slug", db, store);

  assert.deepEqual(decision, { kind: "render" });
  assert.equal(db.venue.findUnique.mock.callCount(), 1);
  assert.equal(db.slugHistory.findUnique.mock.callCount(), 0);
  assert.equal(await store.get("slug_history:live-slug"), undefined);
  assert.equal(_getStatsForTests().directHit, 1);
});

test("proxy-роут: устаревший slug → redirect; найденный редирект кэшируется, повтор без БД", async () => {
  const db = fakeDb();
  db.venue.findUnique.mock.mockImplementation(async () => null);
  db.slugHistory.findUnique.mock.mockImplementation(async () => historicalRow("old-venue"));
  const store = new InMemorySlugCache();

  const first = await resolvePublicProxyRoute("new-venue", db, store);
  const second = await resolvePublicProxyRoute("new-venue", db, store);

  assert.deepEqual(first, { kind: "redirect", targetSlug: "old-venue" });
  assert.deepEqual(second, { kind: "redirect", targetSlug: "old-venue" });
  assert.equal(db.slugHistory.findUnique.mock.callCount(), 1);
});

test("proxy-роут: несуществующий slug → notFound, и «не найден» в прокси НЕ кэшируется", async () => {
  const db = fakeDb();
  db.venue.findUnique.mock.mockImplementation(async () => null);
  db.slugHistory.findUnique.mock.mockImplementation(async () => null);
  const store = new InMemorySlugCache();

  const first = await resolvePublicProxyRoute("missing", db, store);
  const second = await resolvePublicProxyRoute("missing", db, store);

  assert.deepEqual(first, { kind: "notFound" });
  assert.deepEqual(second, { kind: "notFound" });
  // Два запроса — два обращения в БД: прокси не держит «не найден» в памяти,
  // иначе созданное следом заведение с этим slug видело бы устаревший 404.
  assert.equal(db.slugHistory.findUnique.mock.callCount(), 2);
  assert.equal(await store.get("slug_history:missing"), undefined);
});

test("proxy-роут: упавший кэш → устаревший slug всё равно редиректит через БД", async (t) => {
  const db = fakeDb();
  db.venue.findUnique.mock.mockImplementation(async () => null);
  db.slugHistory.findUnique.mock.mockImplementation(async () => historicalRow("old-venue"));
  const errorSpy = t.mock.method(console, "error", () => {});
  const store = new InMemorySlugCache();
  store.get = async () => {
    throw new Error("cache down");
  };

  const decision = await resolvePublicProxyRoute("new-venue", db, store);

  assert.deepEqual(decision, { kind: "redirect", targetSlug: "old-venue" });
  assert.ok(errorSpy.mock.callCount() >= 1);
});

test("proxy-роут: прямой slug имеет приоритет над записью slug_history", async () => {
  const db = fakeDb();
  db.venue.findUnique.mock.mockImplementation(async () => liveVenue());
  db.slugHistory.findUnique.mock.mockImplementation(async () => historicalRow("other"));
  const store = new InMemorySlugCache();

  const decision = await resolvePublicProxyRoute("live-slug", db, store);

  assert.deepEqual(decision, { kind: "render" });
  assert.equal(db.slugHistory.findUnique.mock.callCount(), 0);
});
