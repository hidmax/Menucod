import assert from "node:assert/strict";
import { test } from "node:test";

import {
  formatWeightInput,
  MAX_DISH_WEIGHT_VALUES,
  MAX_VARIANT_WEIGHT_VALUES,
  parseWeightInput,
} from "./weight-input";

test("пустое поле — без граммовки", () => {
  assert.deepEqual(parseWeightInput("", MAX_DISH_WEIGHT_VALUES), { ok: true, values: [] });
  assert.deepEqual(parseWeightInput("   ", MAX_DISH_WEIGHT_VALUES), { ok: true, values: [] });
});

test("значения через слэш с пробелами и без", () => {
  assert.deepEqual(parseWeightInput("500 / 300 / 200", 5), { ok: true, values: [500, 300, 200] });
  assert.deepEqual(parseWeightInput("500/300", 5), { ok: true, values: [500, 300] });
});

test("дробные значения с запятой и точкой", () => {
  assert.deepEqual(parseWeightInput("0,5", 5), { ok: true, values: [0.5] });
  assert.deepEqual(parseWeightInput("1.25 / 0,75", 5), { ok: true, values: [1.25, 0.75] });
});

test("больше максимума значений — ошибка", () => {
  const result = parseWeightInput("1/2/3/4/5/6", MAX_DISH_WEIGHT_VALUES);
  assert.equal(result.ok, false);
});

test("для размера допускается только одно значение", () => {
  assert.equal(parseWeightInput("100 / 200", MAX_VARIANT_WEIGHT_VALUES).ok, false);
  assert.deepEqual(parseWeightInput("100", MAX_VARIANT_WEIGHT_VALUES), { ok: true, values: [100] });
});

test("пустые места, буквы, лишние знаки, три знака после запятой — ошибка", () => {
  assert.equal(parseWeightInput("500 / / 300", 5).ok, false);
  assert.equal(parseWeightInput("500 /", 5).ok, false);
  assert.equal(parseWeightInput("500 г", 5).ok, false);
  assert.equal(parseWeightInput("0,125", 5).ok, false);
  assert.equal(parseWeightInput("0", 5).ok, false);
  assert.equal(parseWeightInput("100000", 5).ok, false);
});

test("обратная запись для поля: запятая вместо точки", () => {
  assert.equal(formatWeightInput([500, 300, 0.5]), "500 / 300 / 0,5");
});
