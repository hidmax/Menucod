import assert from "node:assert/strict";
import { test } from "node:test";

import { staffActionSchema, staffCreateSchema } from "./validation";

test("менеджеру нужны имя, email и надёжный пароль", () => {
  assert.equal(
    staffCreateSchema.safeParse({
      name: "Анна",
      email: "anna@example.com",
      password: "Strong-Pass-2026!",
    }).success,
    true,
  );
  assert.equal(
    staffCreateSchema.safeParse({ name: "А", email: "anna@example.com", password: "12345678" })
      .success,
    false,
  );
});

test("действия над менеджером различаются по полю action", () => {
  assert.equal(staffActionSchema.safeParse({ action: "deactivate" }).success, true);
  assert.equal(
    staffActionSchema.safeParse({ action: "resetPassword", password: "1" }).success,
    false,
  );
  assert.equal(staffActionSchema.safeParse({ action: "fire" }).success, false);
});
