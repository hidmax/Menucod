import assert from "node:assert/strict";
import { test } from "node:test";

import {
  addMenuCartItem,
  changeMenuCartQuantity,
  menuCartStorageKey,
  menuCartTotals,
  parseMenuCart,
  reconcileMenuCart,
} from "./cart";

const pizza = {
  dishId: "dish-pizza",
  dishName: "Маргарита",
  variantId: "variant-small",
  variantLabel: "25 см",
  priceKopecks: 85_000,
};

test("cart localStorage key is scoped to the venue slug", () => {
  assert.equal(menuCartStorageKey("restaurant"), "digitalmenu-cart:restaurant");
  assert.notEqual(menuCartStorageKey("restaurant"), menuCartStorageKey("new-venue"));
});

test("adding the same dish variant increments quantity and totals", () => {
  const first = addMenuCartItem([], pizza);
  const second = addMenuCartItem(first, pizza);
  assert.equal(second.length, 1);
  assert.equal(second[0].quantity, 2);
  assert.deepEqual(menuCartTotals(second), { count: 2, totalKopecks: 170_000 });
});

test("decreasing quantity to zero removes an item; cart data is validated", () => {
  const cart = addMenuCartItem([], pizza);
  assert.deepEqual(changeMenuCartQuantity(cart, cart[0].key, -1), []);
  assert.deepEqual(parseMenuCart("not json"), []);
  assert.deepEqual(parseMenuCart(JSON.stringify([{ ...cart[0], priceKopecks: -5 }])), []);
});

test("cart totals are refreshed without retaining stopped dishes or deleted variants", () => {
  const available = {
    dishId: "dish",
    dishName: "Old",
    priceKopecks: 800,
    variantId: "small",
    variantLabel: "S",
  };
  let cart = addMenuCartItem([], available);
  cart = addMenuCartItem(cart, available);
  cart = addMenuCartItem(cart, { ...available, variantId: "removed" });
  cart = addMenuCartItem(cart, { ...available, dishId: "stopped", variantId: null });
  const updated = reconcileMenuCart(cart, [
    {
      id: "dish",
      name: "New",
      basePriceKopecks: null,
      variants: [{ id: "small", label: "S", priceKopecks: 1000 }],
    },
    { id: "stopped", name: "Stopped", inStopList: true, basePriceKopecks: 200, variants: [] },
  ]);
  assert.equal(updated.removed, 2);
  assert.equal(updated.changed, 1);
  assert.deepEqual(menuCartTotals(updated.items), { count: 2, totalKopecks: 2000 });
  assert.equal(updated.items[0]?.dishName, "New");
});
