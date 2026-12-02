import assert from "node:assert/strict";
import { test } from "node:test";

import { formatKopecks, publicDishPriceLabel } from "./public-format";
import { formatContrastRatio, wcagContrastRatio } from "./theme";

test("WCAG contrast ratio follows the relative luminance formula", () => {
  assert.equal(wcagContrastRatio("#000000", "#FFFFFF"), 21);
  assert.ok((wcagContrastRatio("#777777", "#FFFFFF") ?? 99) < 4.5);
  assert.equal(wcagContrastRatio("invalid", "#FFFFFF"), null);
  assert.equal(formatContrastRatio(4.5), "4.50:1");
});

test("prices format integer kopecks without floating-point rounding", () => {
  assert.equal(formatKopecks(85_000), "850 ₽");
  assert.equal(formatKopecks(85_050), "850,50 ₽");
  assert.equal(formatKopecks(null), "Уточняйте у официанта");
});

test("public price labels handle variants and dishes without a price", () => {
  assert.equal(
    publicDishPriceLabel({
      basePriceKopecks: null,
      variants: [{ priceKopecks: 125_000 }, { priceKopecks: 85_000 }],
    }),
    "от 850 ₽",
  );
  assert.equal(
    publicDishPriceLabel({ basePriceKopecks: null, variants: [] }),
    "Уточняйте у официанта",
  );
});
