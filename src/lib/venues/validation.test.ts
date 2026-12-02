import assert from "node:assert/strict";
import { test } from "node:test";

import { MENU_THEME_PRESETS } from "@/lib/menu/theme";

import { hexColorSchema, venueSlugSchema, venueThemeSchema } from "./validation";

test("slug принимает строчные латинские буквы, цифры и дефисы", () => {
  assert.equal(venueSlugSchema.parse("old-venue-2"), "old-venue-2");
  assert.equal(venueSlugSchema.parse("360"), "360");
});

test("slug отклоняет неверный регистр и разделители", () => {
  for (const slug of ["Old-Venue", "foo_bar", "-cafe", "cafe-", "two--words", "привет"]) {
    assert.equal(venueSlugSchema.safeParse(slug).success, false, slug);
  }
});

test("slug отклоняет системные слова", () => {
  for (const slug of ["admin", "api", "dashboard", "r", "auth", "login", "register", "uploads"]) {
    assert.equal(venueSlugSchema.safeParse(slug).success, false, slug);
  }
});

test("HEX принимает только #RRGGBB и нормализует в верхний регистр", () => {
  assert.equal(hexColorSchema.parse("#b45309"), "#B45309");
  assert.equal(hexColorSchema.safeParse("#FFF").success, false);
  assert.equal(hexColorSchema.safeParse("b45309").success, false);
  assert.equal(hexColorSchema.safeParse("#GG0000").success, false);
});

const baseTheme = {
  backgroundColor: "#102030",
  textColor: "#EEEEEE",
  accentColor: "#FF8800",
  fontKey: "pt-sans",
  cardDisplay: "photo",
  logoKey: null,
  coverKey: null,
};

test("тема без режима считается своими цветами и запоминает их", () => {
  const theme = venueThemeSchema.parse(baseTheme);
  assert.equal(theme.colorMode, "custom");
  assert.equal(theme.backgroundColor, "#102030");
  assert.deepEqual(theme.customColors, {
    backgroundColor: "#102030",
    textColor: "#EEEEEE",
    accentColor: "#FF8800",
  });
});

test("светлая и тёмная темы жёстко задают цвета, свои цвета сохраняются отдельно", () => {
  const custom = { backgroundColor: "#102030", textColor: "#EEEEEE", accentColor: "#FF8800" };
  for (const mode of ["light", "dark"] as const) {
    const theme = venueThemeSchema.parse({ ...baseTheme, colorMode: mode, customColors: custom });
    const preset = MENU_THEME_PRESETS[mode];
    assert.equal(theme.backgroundColor, preset.backgroundColor);
    assert.equal(theme.textColor, preset.textColor);
    assert.equal(theme.accentColor, preset.accentColor);
    assert.deepEqual(theme.customColors, custom);
  }
});

test("неизвестный режим темы отклоняется", () => {
  assert.equal(venueThemeSchema.safeParse({ ...baseTheme, colorMode: "neon" }).success, false);
});
