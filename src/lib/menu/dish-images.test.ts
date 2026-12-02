import assert from "node:assert/strict";
import { test } from "node:test";

import { replacedDishImage } from "./dish-images";

test("only removing or replacing a photo marks its previous key for cleanup", () => {
  assert.equal(replacedDishImage("old", undefined), null);
  assert.equal(replacedDishImage("old", "old"), null);
  assert.equal(replacedDishImage("old", "new"), "old");
  assert.equal(replacedDishImage("old", null), "old");
  assert.equal(replacedDishImage(null, "new"), null);
});
