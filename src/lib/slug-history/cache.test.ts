import assert from "node:assert/strict";
import { test } from "node:test";

import { InMemorySlugCache, SLUG_MISS_TTL_MS, SLUG_NOT_FOUND, SLUG_CACHE_TTL_MS } from "./cache";

test("InMemorySlugCache хранит, отдаёт и удаляет значения", async () => {
  const store = new InMemorySlugCache();
  assert.equal(await store.get("a"), undefined);
  await store.set("a", "value-a", SLUG_CACHE_TTL_MS);
  assert.equal(await store.get("a"), "value-a");
  await store.delete("a");
  assert.equal(await store.get("a"), undefined);
});

test("InMemorySlugCache: запись с истёкшим TTL не отдаётся", async () => {
  let now = 1_000;
  const store = new InMemorySlugCache(() => now);
  await store.set("a", "value-a", 1_000);
  now += 999;
  assert.equal(await store.get("a"), "value-a");
  now += 1;
  assert.equal(await store.get("a"), undefined);
});

test("InMemorySlugCache: deleteAll очищает все ключи инстанса", async () => {
  const store = new InMemorySlugCache();
  await store.set("slug_history:one", "a");
  await store.set("slug_history:two", "b");
  await store.deleteAll();
  assert.equal(await store.get("slug_history:one"), undefined);
  assert.equal(await store.get("slug_history:two"), undefined);
});

test("маркер «не найден» не совпадает с валидным slug", () => {
  assert.ok(!/^[a-z0-9-]+$/.test(SLUG_NOT_FOUND));
});

test("константы TTL соответствуют договорённости: 1 час найденное, 5 минут «не найден»", () => {
  assert.equal(SLUG_CACHE_TTL_MS, 60 * 60 * 1000);
  assert.equal(SLUG_MISS_TTL_MS, 5 * 60 * 1000);
});
