const UNIT_SUFFIX: Record<string, string> = { G: "г", ML: "мл", PCS: "шт" };

/**
 * Граммовка для карточки: одно или несколько значений через слэш, единица измерения в конце.
 * Дробные значения выводятся с запятой: «0,5 л» → «0,5 мл».
 */
export function weightLabel(
  values: ReadonlyArray<number | null | undefined>,
  unit: string | null | undefined,
): string | null {
  const list = values.filter((value): value is number => typeof value === "number" && value > 0);
  if (!list.length || !unit) return null;
  const numbers = list.map((value) => value.toLocaleString("ru-RU", { maximumFractionDigits: 2 }));
  return `${numbers.join(" / ")} ${UNIT_SUFFIX[unit] ?? "шт"}`;
}
