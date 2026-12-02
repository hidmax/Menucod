import type { Prisma } from "@prisma/client";

import type { DishInput } from "./validation";
import { rublesToKopecks } from "./money";

function roundNutrient(value: number | null): number | null {
  return value === null ? null : Math.round(value * 10) / 10;
}

export function toDishData(input: DishInput): {
  fields: Pick<
    Prisma.DishUncheckedCreateInput,
    | "name"
    | "description"
    | "spiciness"
    | "calories"
    | "proteins"
    | "fats"
    | "carbs"
    | "allergens"
    | "weightValues"
    | "weightUnit"
    | "basePriceKopecks"
  >;
  variants: Array<Omit<Prisma.DishVariantUncheckedCreateInput, "dishId">>;
} {
  return {
    fields: {
      name: input.name,
      description: input.description || null,
      spiciness: input.spiciness,
      calories: input.calories,
      proteins: roundNutrient(input.proteins),
      fats: roundNutrient(input.fats),
      carbs: roundNutrient(input.carbs),
      allergens: input.allergens,
      weightValues: input.priceMode === "variants" ? [] : input.weightValues,
      weightUnit: input.priceMode === "variants" ? null : input.weightUnit,
      basePriceKopecks:
        input.priceMode === "single" ? rublesToKopecks(input.basePriceRubles) : null,
    },
    variants:
      input.priceMode === "variants"
        ? input.variants.map((variant, index) => ({
            label: variant.label,
            priceKopecks: rublesToKopecks(variant.priceRubles),
            weightValues: variant.weightValues,
            weightUnit: variant.weightUnit,
            sortOrder: index * 10,
          }))
        : [],
  };
}
