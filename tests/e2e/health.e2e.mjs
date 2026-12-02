import assert from "node:assert/strict";
import { test } from "node:test";

const baseUrl = process.env.E2E_BASE_URL;

test(
  "Health: /api/health отвечает без входа и сообщает о доступности базы",
  { skip: baseUrl ? false : "Set E2E_BASE_URL to run the HTTP E2E suite." },
  async () => {
    const response = await fetch(new URL("/api/health", baseUrl));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), { status: "ok", database: "up" });
  },
);

test(
  "Health deep: ?deep=1 дополнительно проверяет S3 и SMTP и отвечает 503 при недоступном хранилище",
  { skip: baseUrl ? false : "Set E2E_BASE_URL to run the HTTP E2E suite." },
  async () => {
    // В E2E S3 настроен на заглушку, которая не реализует HeadBucket — ожидаем degraded.
    const response = await fetch(new URL("/api/health?deep=1", baseUrl));
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.equal(body.status, "degraded");
    assert.equal(body.database, "up");
    assert.equal(body.storage, "down");
    assert.equal(body.smtp, "unconfigured");
  },
);
