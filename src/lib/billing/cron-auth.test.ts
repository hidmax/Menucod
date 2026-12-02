import assert from "node:assert/strict";
import { test } from "node:test";

import { isValidCronAuthorization } from "./cron-auth";

const secret = "test-cron-secret-with-more-than-thirty-two-bytes";

test("cron authorization requires a configured exact Bearer token", () => {
  assert.equal(isValidCronAuthorization(undefined, `Bearer ${secret}`), false);
  assert.equal(isValidCronAuthorization(secret, null), false);
  assert.equal(isValidCronAuthorization(secret, "Basic token"), false);
  assert.equal(isValidCronAuthorization(secret, `Bearer ${secret}x`), false);
  assert.equal(isValidCronAuthorization(secret, `Bearer ${secret}`), true);
});
