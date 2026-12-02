export type DishCardLayout = "tile" | "wide" | "row";

/**
 * Вид карточки блюда в сетке в 2 колонки. Порядок блюд не меняется, пустых мест не остаётся:
 * - блюдо без фото — строка на всю ширину (название, цена, добавить);
 * - блюда с фото идут плитками по два;
 * - если подряд идёт нечётное число блюд с фото, последнее становится широкой карточкой.
 */
export function dishCardLayouts(hasPhoto: readonly boolean[]): DishCardLayout[] {
  const layouts: DishCardLayout[] = hasPhoto.map((photo) => (photo ? "tile" : "row"));
  let runStart = -1;
  for (let index = 0; index <= layouts.length; index += 1) {
    const inRun = index < layouts.length && layouts[index] === "tile";
    if (inRun && runStart < 0) runStart = index;
    if (!inRun && runStart >= 0) {
      if ((index - runStart) % 2 === 1) layouts[index - 1] = "wide";
      runStart = -1;
    }
  }
  return layouts;
}
