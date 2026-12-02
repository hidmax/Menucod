export const MAX_DISH_WEIGHT_VALUES = 5;
export const MAX_VARIANT_WEIGHT_VALUES = 1;
export const MAX_WEIGHT = 99999;

export type WeightInputResult = { ok: true; values: number[] } | { ok: false; error: string };

/**
 * Разбирает поле граммовки: «500 / 300 / 200», «0,5», «1.25». Пустое поле — без граммовки.
 * Значения отделяются слэшем; дробные допускаются до двух знаков после запятой.
 */
export function parseWeightInput(text: string, maxCount: number): WeightInputResult {
  const trimmed = text.trim();
  if (!trimmed) return { ok: true, values: [] };
  if (!/^[\d.,/\s]+$/.test(trimmed)) {
    return { ok: false, error: "Введите числа через слэш, например: 500 / 300 / 200." };
  }
  const parts = trimmed.split("/").map((part) => part.trim());
  if (parts.some((part) => part === "")) {
    return { ok: false, error: "Между значениями нужен слэш, без пустых мест." };
  }
  if (parts.length > maxCount) {
    return {
      ok: false,
      error:
        maxCount === 1
          ? "Для размера укажите одно значение."
          : `Не больше ${maxCount} значений через слэш.`,
    };
  }
  const values: number[] = [];
  for (const part of parts) {
    const normalized = part.replace(",", ".");
    if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
      return { ok: false, error: `«${part}» — число, не больше двух знаков после запятой.` };
    }
    const value = Number(normalized);
    if (value <= 0 || value > MAX_WEIGHT) {
      return { ok: false, error: `Граммовка от 0 до ${MAX_WEIGHT.toLocaleString("ru-RU")}.` };
    }
    values.push(value);
  }
  return { ok: true, values };
}

/** Значение, которое показываем в поле ввода: запятая вместо точки, без лишних нулей. */
export function formatWeightInput(values: readonly number[]): string {
  return values.map((value) => String(value).replace(".", ",")).join(" / ");
}
