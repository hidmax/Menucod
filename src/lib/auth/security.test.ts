import assert from "node:assert/strict";
import { test } from "node:test";

import { assertSecureAuthSecret } from "./security";

test("production rejects example and development Auth.js secrets", () => {
  const previousSecret = process.env.AUTH_SECRET;
  delete process.env.AUTH_SECRET;
  try {
    for (const secret of [
      undefined,
      "",
      "replace-with-openssl-rand-base64-32",
      "dev-only-auth-secret-change-me",
      "short",
    ]) {
      assert.throws(() => assertSecureAuthSecret(secret, "production"));
    }
  } finally {
    if (previousSecret !== undefined) process.env.AUTH_SECRET = previousSecret;
  }
});

test("production accepts a sufficiently long configured secret", () => {
  assert.doesNotThrow(() => assertSecureAuthSecret("r".repeat(44), "production"));
});

test("development may use a local secret", () => {
  assert.doesNotThrow(() => assertSecureAuthSecret("dev-only", "development"));
});
