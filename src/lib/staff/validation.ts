import { z } from "zod";

import { emailSchema, passwordSchema } from "@/lib/auth/validation";

const nameSchema = z
  .string()
  .trim()
  .min(2, "Имя должно содержать минимум 2 символа.")
  .max(100, "Имя слишком длинное.");

export const staffCreateSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
});

export const staffActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("update"), name: nameSchema, email: emailSchema }),
  z.object({ action: z.literal("resetPassword"), password: passwordSchema }),
  z.object({ action: z.literal("deactivate") }),
  z.object({ action: z.literal("restore") }),
]);

export type StaffAction = z.infer<typeof staffActionSchema>;
