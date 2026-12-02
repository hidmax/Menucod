import { kopecksToRubles } from "@/lib/menu/money";

import type { MenuDish } from "./types";

export function priceLabel(dish: Pick<MenuDish, "basePriceKopecks" | "variants">): string {
  if (dish.basePriceKopecks !== null) {
    return `${kopecksToRubles(dish.basePriceKopecks).replace(".", ",")} ₽`;
  }
  if (dish.variants.length === 0) return "Цена не указана";
  const prices = dish.variants.map(({ priceKopecks }) => priceKopecks);
  const lowest = `${kopecksToRubles(Math.min(...prices)).replace(".", ",")} ₽`;
  return dish.variants.length === 1 ? lowest : `${dish.variants.length} размера · от ${lowest}`;
}

export function hasNoPrice(dish: Pick<MenuDish, "basePriceKopecks" | "variants">): boolean {
  return dish.basePriceKopecks === null && dish.variants.length === 0;
}

/** Целое число из поля формы: пусто — null, нецелое — -1 (сервер вернёт ошибку). */
export function intOrNull(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : -1;
}

/** Число с одним знаком после запятой (граммы белков, жиров, углеводов). */
export function decimalOrNull(value: string): number | null | "invalid" {
  const normalized = value.trim().replace(",", ".");
  if (!normalized) return null;
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(normalized)) return "invalid";
  return Number(normalized);
}

export function formatBytes(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} КБ`
    : `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export function pluralize(count: number, one: string, few: string, many: string): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}
