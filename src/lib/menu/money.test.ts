import assert from "node:assert/strict";
import { test } from "node:test";

import { kopecksToRubles, normalizeMenuSearch, rublesToKopecks } from "./money";

test("рубли переводятся в целые копейки без ошибок округления", () => {
  assert.equal(rublesToKopecks("850"), 85_000);
  assert.equal(rublesToKopecks("850,5"), 85_050);
  assert.equal(rublesToKopecks("0.01"), 1);
});

test("обратное преобразование сохраняет две цифры копеек и пустую цену", () => {
  assert.equal(kopecksToRubles(85_050), "850.50");
  assert.equal(kopecksToRubles(0), "0.00");
  assert.equal(kopecksToRubles(null), "");
});

test("неверные и слишком большие суммы отклоняются", () => {
  assert.throws(() => rublesToKopecks("-1"), /Введите сумму/);
  assert.throws(() => rublesToKopecks("1.001"), /Введите сумму/);
  assert.throws(() => rublesToKopecks("21474836.48"), /превышает/);
});

test("поиск нормализует ё/е, регистр и Unicode", () => {
  assert.equal(normalizeMenuSearch("  Ёлка  "), "елка");
  assert.equal(normalizeMenuSearch("ёлка"), "елка");
});
