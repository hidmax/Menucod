import assert from "node:assert/strict";
import { test } from "node:test";

import { registerSchema, resetPasswordSchema } from "./validation";

const validRegistration = {
  name: "Иван Петров",
  email: "ivan@example.ru",
  password: "Password123",
  passwordConfirm: "Password123",
  role: "CLIENT" as const,
};

test("регистрация без согласия 152-ФЗ отклоняется", () => {
  const result = registerSchema.safeParse(validRegistration);

  assert.equal(result.success, false);
  if (result.success) return;

  const errors = result.error.flatten().fieldErrors;
  assert.deepEqual(errors.consent, ["Без согласия на обработку ПДн регистрация невозможна."]);
});

test("регистрация с consent=on проходит и нормализует email", () => {
  const result = registerSchema.safeParse({
    ...validRegistration,
    email: "  IVAN@Example.RU ",
    consent: "on",
  });

  assert.equal(result.success, true);
  if (!result.success) return;

  assert.equal(result.data.email, "ivan@example.ru");
});

test("пароли должны совпадать", () => {
  const result = registerSchema.safeParse({
    ...validRegistration,
    passwordConfirm: "Password124",
    consent: "on",
  });

  assert.equal(result.success, false);
  if (result.success) return;

  assert.deepEqual(result.error.flatten().fieldErrors.passwordConfirm, ["Пароли не совпадают."]);
});

test("слабый пароль отклоняется", () => {
  const result = registerSchema.safeParse({
    ...validRegistration,
    password: "short",
    passwordConfirm: "short",
    consent: "on",
  });

  assert.equal(result.success, false);
});

test("пароль длиннее лимита bcrypt в UTF-8 отклоняется", () => {
  const longUtf8Password = `${"я".repeat(36)}1`;
  const result = registerSchema.safeParse({
    ...validRegistration,
    password: longUtf8Password,
    passwordConfirm: longUtf8Password,
    consent: "on",
  });

  assert.equal(result.success, false);
  if (result.success) return;

  assert.ok(
    result.error
      .flatten()
      .fieldErrors.password?.includes("Пароль не должен превышать 72 байта в UTF-8."),
  );
});

test("сброс пароля требует токен и совпадающие пароли", () => {
  const badToken = resetPasswordSchema.safeParse({
    token: "too-short",
    password: "Password123",
    passwordConfirm: "Password123",
  });
  assert.equal(badToken.success, false);

  const mismatch = resetPasswordSchema.safeParse({
    token: "x".repeat(43),
    password: "Password123",
    passwordConfirm: "Password124",
  });
  assert.equal(mismatch.success, false);
});
