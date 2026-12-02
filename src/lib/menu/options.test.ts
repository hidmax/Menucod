import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_MENU_OPTIONS, menuOptionsSchema, normalizeMenuOptions } from "./options";

test("без сохранённых настроек действуют значения по умолчанию", () => {
  assert.deepEqual(normalizeMenuOptions(undefined), DEFAULT_MENU_OPTIONS);
  assert.deepEqual(normalizeMenuOptions(null), DEFAULT_MENU_OPTIONS);
  assert.deepEqual(normalizeMenuOptions([]), DEFAULT_MENU_OPTIONS);
});

test("частично сохранённые настройки дополняются значениями по умолчанию", () => {
  assert.deepEqual(normalizeMenuOptions({ allergens: false }), {
    ...DEFAULT_MENU_OPTIONS,
    allergens: false,
  });
});

test("повреждённые настройки заменяются значениями по умолчанию", () => {
  assert.deepEqual(normalizeMenuOptions({ calories: "yes" }), DEFAULT_MENU_OPTIONS);
  assert.equal(menuOptionsSchema.safeParse({ allergens: true }).success, false);
});
