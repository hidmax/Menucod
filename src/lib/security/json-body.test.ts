import assert from "node:assert/strict";
import { test } from "node:test";

import { readJsonBody } from "./json-body";

test("JSON body helper accepts bounded JSON", async () => {
  const request = new Request("http://localhost/api/test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Кафе" }),
  });

  assert.deepEqual(await readJsonBody(request), { ok: true, value: { name: "Кафе" } });
});

test("JSON body helper rejects unexpected media type", async () => {
  const request = new Request("http://localhost/api/test", {
    method: "POST",
    headers: { "content-type": "text/plain" },
    body: "payload",
  });

  assert.deepEqual(await readJsonBody(request), {
    ok: false,
    status: 415,
    error: "Ожидается application/json.",
  });
});

test("JSON body helper rejects oversized bodies", async () => {
  const request = new Request("http://localhost/api/test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ value: "x".repeat(100) }),
  });

  const result = await readJsonBody(request, 32);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.status, 413);
});
