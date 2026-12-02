import assert from "node:assert/strict";
import { test } from "node:test";

import { CATEGORY_ICON_KEYS } from "@/lib/menu/validation";

import { DRAWN_CATEGORY_ICON_KEYS, MENU_CATEGORY_ICONS, SUPERSEDED_ICON_KEYS } from "./menu-icons";

test("каждый допустимый ключ значка нарисован, лишних значков нет", () => {
  assert.deepEqual([...CATEGORY_ICON_KEYS].sort(), Object.keys(MENU_CATEGORY_ICONS).sort());
});

test("нарисованный набор под разделы меню: 13 значков с названиями разделов", () => {
  assert.equal(DRAWN_CATEGORY_ICON_KEYS.length, 13);
  assert.equal(new Set(DRAWN_CATEGORY_ICON_KEYS).size, 13);
  const labels = DRAWN_CATEGORY_ICON_KEYS.map((key) => MENU_CATEGORY_ICONS[key].label);
  assert.deepEqual(labels, [
    "Мезе",
    "Холодные закуски",
    "Салаты",
    "Горячие закуски",
    "Супы",
    "Горячие блюда",
    "Пасты",
    "Мангал",
    "Мучные изделия",
    "Гарниры",
    "Десерты",
    "Домашнее варенье",
    "Соусы",
  ]);
});

test("у каждого ключа набора есть значок в допустимых ключах", () => {
  for (const key of DRAWN_CATEGORY_ICON_KEYS) {
    assert.ok((CATEGORY_ICON_KEYS as readonly string[]).includes(key), key);
  }
});

test("старые значки, которые заменил набор, остаются рабочими и не дублируют названия в выборе", () => {
  const drawnLabels = new Set(
    DRAWN_CATEGORY_ICON_KEYS.map((key) => MENU_CATEGORY_ICONS[key].label),
  );
  for (const key of SUPERSEDED_ICON_KEYS) {
    assert.ok(MENU_CATEGORY_ICONS[key], key);
    assert.ok(drawnLabels.has(MENU_CATEGORY_ICONS[key].label), key);
  }
  const shown = Object.keys(MENU_CATEGORY_ICONS)
    .filter((key) => !SUPERSEDED_ICON_KEYS.includes(key))
    .map((key) => MENU_CATEGORY_ICONS[key].label);
  assert.equal(new Set(shown).size, shown.length, "в выборе нет значков с одинаковым названием");
});
