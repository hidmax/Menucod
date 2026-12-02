import assert from "node:assert/strict";
import { test } from "node:test";

import {
  chefCreateSchema,
  chefItemSaveSchema,
  priceToKopecksOrNull,
  yandexPublicUrlSchema,
} from "./validation";

test("ссылка на Яндекс.Диск принимается только в формате disk.yandex.ru/d/…", () => {
  assert.equal(
    yandexPublicUrlSchema.safeParse("https://disk.yandex.ru/d/QbxvUn8-qLhGXg").success,
    true,
  );
  assert.equal(yandexPublicUrlSchema.safeParse("https://disk.yandex.com/d/Abc123").success, true);
  assert.equal(yandexPublicUrlSchema.safeParse("https://yadi.sk/d/Abc123").success, true);
  assert.equal(yandexPublicUrlSchema.safeParse("https://example.com/d/abc").success, false);
  assert.equal(yandexPublicUrlSchema.safeParse("https://disk.yandex.ru/foo").success, false);
  assert.equal(yandexPublicUrlSchema.safeParse("").success, false);
});

test("создание набора требует название и ссылку на Яндекс.Диск", () => {
  const base = { name: "Ужин — ноябрь", publicUrl: "https://disk.yandex.ru/d/QbxvUn8-qLhGXg" };
  assert.equal(chefCreateSchema.safeParse(base).success, true);
  assert.equal(chefCreateSchema.safeParse({ ...base, name: "А" }).success, false);
  assert.equal(
    chefCreateSchema.safeParse({ ...base, publicUrl: "https://example.com" }).success,
    false,
  );
});

test("подпись блюда требует пару «вес + единица»", () => {
  const base = {
    itemId: "item1",
    name: "Салат",
    category: "",
    description: "",
    composition: "",
    priceRubles: "450",
    weightValue: null,
    weightUnit: null,
    calories: null,
    proteins: null,
    fats: null,
    carbs: null,
    spiciness: 0,
    allergens: [],
    variants: [],
  };
  assert.equal(chefItemSaveSchema.safeParse(base).success, true);
  assert.equal(
    chefItemSaveSchema.safeParse({ ...base, weightValue: 250, weightUnit: null }).success,
    false,
  );
  assert.equal(
    chefItemSaveSchema.safeParse({ ...base, weightValue: null, weightUnit: "G" }).success,
    false,
  );
  assert.equal(
    chefItemSaveSchema.safeParse({ ...base, weightValue: 250, weightUnit: "G" }).success,
    true,
  );
});

test("цена переводится из рублей в копейки, пустая строка — null", () => {
  assert.equal(priceToKopecksOrNull(""), null);
  assert.equal(priceToKopecksOrNull("850"), 85000);
  assert.equal(priceToKopecksOrNull("850,50"), 85050);
  assert.equal(priceToKopecksOrNull(" 12.5 "), 1250);
  assert.throws(() => priceToKopecksOrNull("abc"));
  assert.throws(() => priceToKopecksOrNull("12.345"));
});
