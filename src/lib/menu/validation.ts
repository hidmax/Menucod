import { z } from "zod";

export const CATEGORY_ICON_KEYS = [
  "apple",
  "beer",
  "beef",
  "cake",
  "candy",
  "carrot",
  "chef",
  "cherry",
  "coffee",
  "cookie",
  "croissant",
  "cup",
  "citrus",
  "drumstick",
  "egg",
  "fish",
  "flame",
  "glass",
  "grape",
  "ice-cream",
  "martini",
  "milk",
  "pizza",
  "salad",
  "sandwich",
  "soup",
  "utensils",
  "wheat",
  "wine",
  "cooking-pot",
  "meze",
  "cold-starters",
  "salad-bowl",
  "hot-starters",
  "soup-bowl",
  "hot-dishes",
  "pasta",
  "grill",
  "pies",
  "sides",
  "dessert",
  "jam",
  "sauces",
] as const;

export const ALLERGENS = [
  { key: "gluten", label: "Глютен" },
  { key: "crustaceans", label: "Ракообразные" },
  { key: "eggs", label: "Яйца" },
  { key: "fish", label: "Рыба" },
  { key: "peanuts", label: "Арахис" },
  { key: "soy", label: "Соя" },
  { key: "milk", label: "Молоко" },
  { key: "nuts", label: "Орехи" },
  { key: "celery", label: "Сельдерей" },
  { key: "mustard", label: "Горчица" },
  { key: "sesame", label: "Кунжут" },
  { key: "sulphites", label: "Сульфиты" },
  { key: "lupin", label: "Люпин" },
  { key: "molluscs", label: "Моллюски" },
] as const;

/** Аллерген из справочника (ключ) или произвольный текст, например «Кориандр». */
const allergenEntrySchema = z
  .string()
  .trim()
  .min(1)
  .max(40, "Название аллергена не длиннее 40 символов.")
  .regex(/^[\p{L}\p{N} .,()\-/+%]+$/u, "Аллерген может содержать буквы, цифры и простые знаки.");

const nutrientSchema = z.number().min(0).max(999.9, "Не больше 999,9 г.").nullable().default(null);

const iconKeySchema = z.enum(CATEGORY_ICON_KEYS);
const nonEmptyName = z.string().trim().min(1, "Введите название.").max(120);

export const categoryInputSchema = z.object({
  name: nonEmptyName,
  iconKey: iconKeySchema.nullable(),
  /** Пользовательская иконка (preset icon, до 50×50 px). Заменяет iconKey, null — убрать. */
  iconImageKey: z.string().min(1).max(300).nullable().default(null),
});

export const categoryCreateSchema = categoryInputSchema.extend({
  /** Куда добавить новый раздел: в начало или в конец списка. */
  position: z.enum(["top", "bottom"]).default("bottom"),
});

export const categoryOrderSchema = z.object({
  categoryIds: z.array(z.string().min(1).max(64)).min(1).max(500),
});

const optionalInt = z.number().int().nonnegative().nullable();
const weightUnitSchema = z.enum(["G", "ML", "PCS"]);

/** Граммовка: до maxCount значений (через слэш), дробные — не больше двух знаков после запятой. */
const weightValuesSchema = (maxCount: number) =>
  z
    .array(
      z
        .number()
        .positive()
        .max(99999)
        .refine(
          (value) => Number(value.toFixed(2)) === value,
          "Не больше двух знаков после запятой.",
        ),
    )
    .max(maxCount);

const variantInputSchema = z
  .object({
    id: z.string().min(1).max(64).optional(),
    label: z.string().trim().min(1, "Укажите название варианта.").max(80),
    priceRubles: z.string().trim().min(1, "Укажите цену варианта.").max(16),
    weightValues: weightValuesSchema(1),
    weightUnit: weightUnitSchema.nullable(),
  })
  .refine((variant) => (variant.weightValues.length === 0) === (variant.weightUnit === null), {
    message: "Укажите и вес, и единицу измерения.",
    path: ["weightValues"],
  });

export const dishInputSchema = z
  .object({
    name: nonEmptyName,
    description: z.string().trim().max(4000).nullable(),
    categoryId: z.string().min(1).max(64),
    spiciness: z.number().int().min(0).max(3),
    calories: optionalInt,
    proteins: nutrientSchema,
    fats: nutrientSchema,
    carbs: nutrientSchema,
    allergens: z.array(allergenEntrySchema).max(30),
    weightValues: weightValuesSchema(5),
    weightUnit: weightUnitSchema.nullable(),
    priceMode: z.enum(["single", "variants", "none"]),
    basePriceRubles: z.string().trim().max(16),
    variants: z.array(variantInputSchema).max(30),
    image: z.discriminatedUnion("action", [
      z.object({ action: z.literal("keep") }),
      z.object({ action: z.literal("remove") }),
      z.object({ action: z.literal("set"), key: z.string().min(1).max(300) }),
    ]),
  })
  .refine(
    (dish) => {
      const names = dish.allergens.map((entry) => entry.toLocaleLowerCase("ru-RU"));
      return new Set(names).size === names.length;
    },
    { message: "Аллергены не должны повторяться.", path: ["allergens"] },
  )
  .refine(
    (dish) => {
      const ids = dish.variants.flatMap(({ id }) => (id ? [id] : []));
      return new Set(ids).size === ids.length;
    },
    { message: "Варианты не должны повторяться.", path: ["variants"] },
  )
  .refine((dish) => (dish.weightValues.length === 0) === (dish.weightUnit === null), {
    message: "Укажите и вес, и единицу измерения.",
    path: ["weightValues"],
  })
  .refine(
    (dish) =>
      (dish.priceMode === "single" &&
        dish.basePriceRubles.length > 0 &&
        dish.variants.length === 0) ||
      (dish.priceMode === "variants" && dish.variants.length > 0) ||
      (dish.priceMode === "none" &&
        dish.basePriceRubles.length === 0 &&
        dish.variants.length === 0),
    {
      message: "Выберите одну цену, добавьте варианты или укажите, что цена не задана.",
      path: ["priceMode"],
    },
  );

export const dishOrderSchema = z.object({
  categoryId: z.string().min(1).max(64),
  dishIds: z.array(z.string().min(1).max(64)).min(1).max(1000),
});

export const stopListSchema = z.object({
  inStopList: z.boolean(),
});

export type DishInput = z.infer<typeof dishInputSchema>;
