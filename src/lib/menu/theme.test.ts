import assert from "node:assert/strict";
import test from "node:test";

import { isDarkMenuTheme, menuPaletteVars, onAccentColor, wcagContrastRatio } from "./theme";

const LIGHT = { backgroundColor: "#F6F0E6", textColor: "#2A211A", accentColor: "#A65F33" };
const DARK = { backgroundColor: "#14110F", textColor: "#F2EBE2", accentColor: "#C98A5C" };

test("light and dark themes are detected from the background colour", () => {
  assert.equal(isDarkMenuTheme(LIGHT.backgroundColor), false);
  assert.equal(isDarkMenuTheme(DARK.backgroundColor), true);
});

test("accent controls always get readable text", () => {
  assert.equal(onAccentColor(LIGHT.accentColor), "#FFFFFF");
  assert.equal(onAccentColor(DARK.accentColor), "#1A120C");
  for (const palette of [LIGHT, DARK]) {
    const vars = menuPaletteVars(palette);
    assert.ok((wcagContrastRatio(vars["--m-on-accent"], palette.accentColor) ?? 0) >= 4.5);
  }
});

test("derived secondary text stays readable on both themes", () => {
  for (const palette of [LIGHT, DARK]) {
    const vars = menuPaletteVars(palette);
    assert.ok((wcagContrastRatio(vars["--m-muted"], palette.backgroundColor) ?? 0) >= 4.5);
    assert.ok((wcagContrastRatio(vars["--m-faint"], palette.backgroundColor) ?? 0) >= 3);
  }
});

test("dark surfaces step lighter than the page, light surfaces step towards white", () => {
  const dark = menuPaletteVars(DARK);
  const light = menuPaletteVars(LIGHT);
  const lum = (hex: string) => wcagContrastRatio(hex, "#000000") ?? 0;
  assert.ok(lum(dark["--m-surface2"]) > lum(dark["--m-surface"]));
  assert.ok(lum(dark["--m-surface"]) > lum(DARK.backgroundColor));
  assert.ok(lum(light["--m-bg2"]) > lum(LIGHT.backgroundColor));
});
