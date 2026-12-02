import type { Prisma } from "@prisma/client";
import { z } from "zod";

/** Какие необязательные поля карточки блюда включены у заведения. */
export const menuOptionsSchema = z.object({
  allergens: z.boolean(),
  calories: z.boolean(),
  /** Калории, белки, жиры, углеводы — для меню правильного питания. */
  nutrition: z.boolean(),
});

export type MenuOptions = z.infer<typeof menuOptionsSchema>;

export const DEFAULT_MENU_OPTIONS: MenuOptions = {
  allergens: true,
  calories: true,
  nutrition: false,
};

export function normalizeMenuOptions(value: Prisma.JsonValue | undefined): MenuOptions {
  const candidate =
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? { ...DEFAULT_MENU_OPTIONS, ...value }
      : DEFAULT_MENU_OPTIONS;
  const parsed = menuOptionsSchema.safeParse(candidate);
  return parsed.success ? parsed.data : DEFAULT_MENU_OPTIONS;
}
