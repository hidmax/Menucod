import { z } from "zod";

import { STANDARD_TARIFFS } from "./tariffs";

const planSchema = z.enum(["MONTH", "QUARTER", "YEAR"]);
const planCodeSchema = z
  .string()
  .trim()
  .min(2)
  .max(32)
  .regex(/^[A-Z][A-Z0-9_]*$/);
const standardPlanCodes = new Set<string>(STANDARD_TARIFFS.map(({ code }) => code));

export const createInvoiceSchema = z
  .object({
    venueId: z.string().trim().min(1).max(64),
    plan: planSchema,
    planCode: planCodeSchema,
    amountRubles: z.string().trim().max(16).optional(),
    comment: z.string().trim().max(2000).optional().default(""),
  })
  .superRefine((value, context) => {
    if (!standardPlanCodes.has(value.planCode) && !value.amountRubles?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["amountRubles"],
        message: "Укажите сумму в рублях для произвольного тарифа.",
      });
    }
  });

export const subscriptionAdminActionSchema = z
  .discriminatedUnion("action", [
    z.object({
      action: z.literal("extendTrial"),
      days: z.number().int().min(1).max(365),
    }),
    z.object({
      action: z.literal("extendAccess"),
      days: z.number().int().min(1).max(3650),
    }),
    z.object({
      action: z.literal("setGraceDays"),
      /** Льготный период заведения в днях; null — вернуть стандартные 5 дней. */
      days: z.number().int().min(0).max(90).nullable(),
    }),
    z.object({
      action: z.literal("forceStatus"),
      status: z.enum(["ACTIVE", "SUSPENDED"]),
      days: z.number().int().min(1).max(3650).optional(),
    }),
  ])
  .superRefine((value, context) => {
    if (value.action === "forceStatus" && value.status === "ACTIVE" && !value.days) {
      context.addIssue({
        code: "custom",
        path: ["days"],
        message: "Укажите число дней для принудительной активации.",
      });
    }
  });
