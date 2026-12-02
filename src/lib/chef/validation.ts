import { z } from "zod";

import { rublesToKopecks } from "@/lib/menu/money";

export const chefNameSchema = z
  .string()
  .trim()
  .min(2, "Название набора — минимум 2 символа.")
  .max(100, "Название набора слишком длинное.");

/// Публичная ссылка на файл или папку Яндекс.Диска: disk.yandex.ru/d/… или yadi.sk/d/….
export const yandexPublicUrlSchema = z
  .string()
  .trim()
  .min(1, "Вставьте ссылку на папку Яндекс.Диска.")
  .max(500, "Ссылка слишком длинная.")
  .refine((value) => {
    try {
      const url = new URL(value);
      const host = url.hostname.toLowerCase();
      return (
        (host === "disk.yandex.ru" ||
          host === "disk.yandex.com" ||
          host === "yadi.sk" ||
          host.endsWith(".disk.yandex.ru")) &&
        url.pathname.startsWith("/d/")
      );
    } catch {
      return false;
    }
  }, "Нужна публичная ссылка Яндекс.Диска вида disk.yandex.ru/d/… (поделитесь папкой по ссылке).");

/// Создание формы: название + ссылка на папку с фото (+ опционально заведение).
export const chefCreateSchema = z.object({
  name: chefNameSchema,
  publicUrl: yandexPublicUrlSchema,
  venueId: z.string().min(1).max(64).optional(),
});

const allergenSchema = z.string().trim().min(1, "Аллерген не может быть пустым.").max(40);

const variantSchema = z
  .object({
    label: z.string().trim().min(1, "Укажите название размера.").max(80),
    priceRubles: z.string().trim().min(1, "Укажите цену размера.").max(16),
    weightValue: z.number().int().positive().nullable(),
    weightUnit: z.enum(["G", "ML", "PCS"]).nullable(),
  })
  .refine(
    (variant) =>
      (variant.weightValue === null && variant.weightUnit === null) ||
      (variant.weightValue !== null && variant.weightUnit !== null),
    { message: "Для размера укажите и вес, и единицу измерения.", path: ["weightValue"] },
  );

export const chefItemSaveSchema = z
  .object({
    itemId: z.string().min(1).max(64),
    name: z.string().trim().max(120),
    category: z.string().trim().max(120),
    description: z.string().trim().max(4000),
    composition: z.string().trim().max(4000),
    priceRubles: z.string().trim().max(16),
    weightValue: z.number().int().positive().nullable(),
    weightUnit: z.enum(["G", "ML", "PCS"]).nullable(),
    calories: z.number().int().nonnegative().nullable(),
    proteins: z.number().min(0).max(999.9).nullable(),
    fats: z.number().min(0).max(999.9).nullable(),
    carbs: z.number().min(0).max(999.9).nullable(),
    spiciness: z.number().int().min(0).max(3),
    allergens: z.array(allergenSchema).max(30),
    variants: z.array(variantSchema).max(30),
  })
  .refine(
    (item) =>
      (item.weightValue === null && item.weightUnit === null) ||
      (item.weightValue !== null && item.weightUnit !== null),
    { message: "Укажите и вес, и единицу измерения.", path: ["weightValue"] },
  );

/** Пустая строка → null; иначе рубли → копейки (бросает на неверном формате). */
export function priceToKopecksOrNull(priceRubles: string): number | null {
  const trimmed = priceRubles.trim();
  if (!trimmed) return null;
  return rublesToKopecks(trimmed);
}
