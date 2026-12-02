import { z } from "zod";

import { SELF_REGISTRATION_ROLES } from "@/lib/labels";

import type { AuthFieldErrors } from "./form-state";

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Введите корректный email.").max(254, "Email слишком длинный."));

/** Минимум 10 символов, хотя бы одна буква и одна цифра. */
export const passwordSchema = z
  .string()
  .min(10, "Пароль должен содержать минимум 10 символов.")
  .max(128, "Пароль не должен превышать 128 символов.")
  .refine(
    (value) => new TextEncoder().encode(value).byteLength <= 72,
    "Пароль не должен превышать 72 байта в UTF-8.",
  )
  .regex(/[A-Za-zА-Яа-яЁё]/, "Пароль должен содержать хотя бы одну букву.")
  .regex(/\d/, "Пароль должен содержать хотя бы одну цифру.");

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Введите пароль.").max(128, "Пароль слишком длинный."),
  next: z.string().max(200).optional(),
});

export const registerSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Имя должно содержать минимум 2 символа.")
      .max(100, "Имя слишком длинное."),
    email: emailSchema,
    password: passwordSchema,
    passwordConfirm: z.string(),
    role: z.enum(SELF_REGISTRATION_ROLES),
    // Не использовать .optional().refine(): в Zod 4 refine не вызывается для
    // отсутствующего необязательного поля, и регистрация без согласия проходит.
    consent: z.literal("on", {
      error: "Без согласия на обработку ПДн регистрация невозможна.",
    }),
    ref: z
      .string()
      .trim()
      .max(64, "Реферальный код слишком длинный.")
      .optional()
      .transform((value) => (value ? value : undefined)),
  })
  .refine((data) => data.password === data.passwordConfirm, {
    path: ["passwordConfirm"],
    message: "Пароли не совпадают.",
  });

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z
  .object({
    token: z
      .string()
      .min(20, "Ссылка сброса пароля выглядит некорректно.")
      .max(200, "Ссылка сброса пароля выглядит некорректно."),
    password: passwordSchema,
    passwordConfirm: z.string(),
  })
  .refine((data) => data.password === data.passwordConfirm, {
    path: ["passwordConfirm"],
    message: "Пароли не совпадают.",
  });

export function fieldErrorsFromZod(error: z.ZodError): AuthFieldErrors {
  const flattened = z.flattenError(error);
  const result: AuthFieldErrors = {};

  for (const [field, messages] of Object.entries(flattened.fieldErrors)) {
    if (Array.isArray(messages) && messages.length > 0) {
      result[field] = messages.map(String);
    }
  }

  return result;
}
