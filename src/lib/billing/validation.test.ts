import assert from "node:assert/strict";
import { test } from "node:test";

import { subscriptionAdminActionSchema } from "./validation";

test("льготный период задаётся от 0 до 90 дней или сбрасывается в null", () => {
  for (const days of [0, 5, 90, null]) {
    assert.equal(
      subscriptionAdminActionSchema.safeParse({ action: "setGraceDays", days }).success,
      true,
    );
  }
  for (const days of [-1, 91, 2.5, "5"]) {
    assert.equal(
      subscriptionAdminActionSchema.safeParse({ action: "setGraceDays", days }).success,
      false,
    );
  }
});
