import assert from "node:assert/strict";
import { test } from "node:test";

import { weightLabel } from "./weight-label";

test("одно значение: число и единица", () => {
  assert.equal(weightLabel([120], "G"), "120 г");
  assert.equal(weightLabel([330], "ML"), "330 мл");
  assert.equal(weightLabel([2], "PCS"), "2 шт");
});

test("несколько значений через слэш, единица одна в конце", () => {
  assert.equal(weightLabel([500, 300, 200], "G"), "500 / 300 / 200 г");
  assert.equal(weightLabel([200, 100], "ML"), "200 / 100 мл");
});

test("дробные значения выводятся с запятой", () => {
  assert.equal(weightLabel([0.5], "ML"), "0,5 мл");
  assert.equal(weightLabel([1.25, 0.75], "G"), "1,25 / 0,75 г");
});

test("пустые и нулевые значения пропускаются", () => {
  assert.equal(weightLabel([120, null, 0, undefined, 50], "G"), "120 / 50 г");
});

test("без значений или без единицы подписи нет", () => {
  assert.equal(weightLabel([], "G"), null);
  assert.equal(weightLabel([null], "G"), null);
  assert.equal(weightLabel([120], null), null);
});
