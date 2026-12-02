export function formatKopecks(value: number | null): string {
  if (value === null || !Number.isSafeInteger(value) || value < 0) return "Уточняйте у официанта";
  const rubles = Math.floor(value / 100).toLocaleString("ru-RU");
  const kopecks = value % 100;
  return kopecks === 0 ? `${rubles} ₽` : `${rubles},${String(kopecks).padStart(2, "0")} ₽`;
}

export function publicDishPriceLabel(dish: {
  basePriceKopecks: number | null;
  variants: ReadonlyArray<{ priceKopecks: number }>;
}): string {
  if (dish.basePriceKopecks !== null) return formatKopecks(dish.basePriceKopecks);
  if (dish.variants.length === 0) return "Уточняйте у официанта";
  const lowest = Math.min(...dish.variants.map(({ priceKopecks }) => priceKopecks));
  return `от ${formatKopecks(lowest)}`;
}
