import assert from "node:assert/strict";
import { test } from "node:test";

import { categoryCreateSchema, dishInputSchema } from "./validation";

const baseDish = {
  name: "Пицца",
  description: null,
  categoryId: "category-one",
  spiciness: 0,
  calories: null,
  allergens: [],
  weightValues: [],
  weightUnit: null,
  priceMode: "none" as const,
  basePriceRubles: "",
  variants: [],
  image: { action: "keep" as const },
};

test("варианты размеров допускают отдельные цены и вес", () => {
  const result = dishInputSchema.safeParse({
    ...baseDish,
    priceMode: "variants",
    variants: [
      {
        label: "25 см",
        priceRubles: "850",
        weightValues: [400],
        weightUnit: "G",
      },
      {
        label: "35 см",
        priceRubles: "1250.50",
        weightValues: [650],
        weightUnit: "G",
      },
    ],
  });
  assert.equal(result.success, true);
});

test("вариант без цены или с неполным весом отклоняется", () => {
  const missingPrice = dishInputSchema.safeParse({
    ...baseDish,
    priceMode: "variants",
    variants: [{ label: "Большой", priceRubles: "", weightValues: [], weightUnit: null }],
  });
  const incompleteWeight = dishInputSchema.safeParse({
    ...baseDish,
    priceMode: "variants",
    variants: [{ label: "Большой", priceRubles: "500", weightValues: [300], weightUnit: null }],
  });
  assert.equal(missingPrice.success, false);
  assert.equal(incompleteWeight.success, false);
});

test("блюдо без цены остаётся валидным и отличается от нулевой цены", () => {
  assert.equal(dishInputSchema.safeParse(baseDish).success, true);
  assert.equal(
    dishInputSchema.safeParse({
      ...baseDish,
      priceMode: "single",
      basePriceRubles: "0",
    }).success,
    true,
  );
});

test("свой аллерген принимается, дубли без учёта регистра и длинные названия отклоняются", () => {
  assert.equal(
    dishInputSchema.safeParse({ ...baseDish, allergens: ["gluten", "кориандр"] }).success,
    true,
  );
  assert.equal(
    dishInputSchema.safeParse({ ...baseDish, allergens: ["Кориандр", "кориандр"] }).success,
    false,
  );
  assert.equal(
    dishInputSchema.safeParse({ ...baseDish, allergens: ["я".repeat(41)] }).success,
    false,
  );
});

test("КБЖУ принимает неотрицательные граммы и отклоняет отрицательные", () => {
  assert.equal(
    dishInputSchema.safeParse({ ...baseDish, proteins: 12.5, fats: 8, carbs: 30.25 }).success,
    true,
  );
  assert.equal(dishInputSchema.safeParse({ ...baseDish, proteins: -1 }).success, false);
});

test("новый раздел можно добавить сверху или снизу", () => {
  assert.equal(
    categoryCreateSchema.safeParse({ name: "Завтраки", iconKey: null, position: "top" }).success,
    true,
  );
  assert.equal(
    categoryCreateSchema.safeParse({ name: "Завтраки", iconKey: null, position: "middle" }).success,
    false,
  );
});

test("граммовка блюда: до пяти значений через слэш, дробные до двух знаков", () => {
  assert.equal(
    dishInputSchema.safeParse({
      ...baseDish,
      weightValues: [500, 300, 200, 150, 100],
      weightUnit: "G",
    }).success,
    true,
  );
  assert.equal(
    dishInputSchema.safeParse({ ...baseDish, weightValues: [1, 2, 3, 4, 5, 6], weightUnit: "G" })
      .success,
    false,
  );
  assert.equal(
    dishInputSchema.safeParse({ ...baseDish, weightValues: [0.5], weightUnit: "ML" }).success,
    true,
  );
  assert.equal(
    dishInputSchema.safeParse({ ...baseDish, weightValues: [0.125], weightUnit: "ML" }).success,
    false,
  );
});

test("граммовка без единицы или единица без граммовки отклоняются", () => {
  assert.equal(
    dishInputSchema.safeParse({ ...baseDish, weightValues: [500], weightUnit: null }).success,
    false,
  );
  assert.equal(
    dishInputSchema.safeParse({ ...baseDish, weightValues: [], weightUnit: "G" }).success,
    false,
  );
});
