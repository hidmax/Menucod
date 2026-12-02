import assert from "node:assert/strict";
import { test } from "node:test";

import { dishCardLayouts } from "./dish-layout";

test("блюда с фото идут плитками по два", () => {
  assert.deepEqual(dishCardLayouts([true, true, true, true]), ["tile", "tile", "tile", "tile"]);
});

test("блюда без фото — строки на всю ширину", () => {
  assert.deepEqual(dishCardLayouts([false, false]), ["row", "row"]);
});

test("нечётное фото в серии становится широкой карточкой, а не оставляет пустое место", () => {
  assert.deepEqual(dishCardLayouts([true, true, true]), ["tile", "tile", "wide"]);
  assert.deepEqual(dishCardLayouts([true, false]), ["wide", "row"]);
  assert.deepEqual(dishCardLayouts([false, true, false]), ["row", "wide", "row"]);
});

test("каждая серия фото считается отдельно, порядок сохраняется", () => {
  assert.deepEqual(dishCardLayouts([true, true, false, true, true, true, false, true]), [
    "tile",
    "tile",
    "row",
    "tile",
    "tile",
    "wide",
    "row",
    "wide",
  ]);
});

test("пустая категория не ломает расчёт", () => {
  assert.deepEqual(dishCardLayouts([]), []);
});

test("в каждой серии плиток чётное число, то есть строки сетки заполнены", () => {
  const hasPhoto = Array.from({ length: 64 }, (_, index) => (index * 7 + (index >> 2)) % 3 !== 0);
  const layouts = dishCardLayouts(hasPhoto);
  let tiles = 0;
  for (const layout of [...layouts, "row"]) {
    if (layout === "tile") tiles += 1;
    else {
      assert.equal(tiles % 2, 0);
      tiles = 0;
    }
  }
});
