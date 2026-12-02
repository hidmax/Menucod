export type MenuCartItem = {
  key: string;
  dishId: string;
  dishName: string;
  variantId: string | null;
  variantLabel: string | null;
  priceKopecks: number;
  quantity: number;
};

export type NewMenuCartItem = Omit<MenuCartItem, "key" | "quantity">;
export const MAX_CART_LINES = 100;
export type MenuCartDish = {
  id: string;
  name: string;
  basePriceKopecks: number | null;
  inStopList?: boolean;
  variants: { id: string; label: string; priceKopecks: number }[];
};

export function menuCartStorageKey(slug: string): string {
  return `digitalmenu-cart:${slug}`;
}

function isMenuCartItem(value: unknown): value is MenuCartItem {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Partial<MenuCartItem>;
  return (
    typeof item.key === "string" &&
    typeof item.dishId === "string" &&
    typeof item.dishName === "string" &&
    (item.variantId === null || typeof item.variantId === "string") &&
    (item.variantLabel === null || typeof item.variantLabel === "string") &&
    Number.isSafeInteger(item.priceKopecks) &&
    Number.isSafeInteger(item.quantity) &&
    (item.priceKopecks ?? -1) >= 0 &&
    (item.quantity ?? 0) > 0 &&
    (item.quantity ?? 1000) <= 99
  );
}

export function parseMenuCart(value: string | null): MenuCartItem[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter(isMenuCartItem).slice(0, MAX_CART_LINES) : [];
  } catch {
    return [];
  }
}

export function menuCartKey(dishId: string, variantId: string | null): string {
  return `${dishId}:${variantId ?? "base"}`;
}

export function addMenuCartItem(cart: MenuCartItem[], item: NewMenuCartItem): MenuCartItem[] {
  const key = menuCartKey(item.dishId, item.variantId);
  const existing = cart.find((current) => current.key === key);
  if (existing) {
    return cart.map((current) =>
      current.key === key
        ? { ...current, ...item, quantity: Math.min(current.quantity + 1, 99) }
        : current,
    );
  }
  return cart.length >= MAX_CART_LINES ? cart : [...cart, { ...item, key, quantity: 1 }];
}

export function reconcileMenuCart(cart: MenuCartItem[], dishes: MenuCartDish[]) {
  const byId = new Map(dishes.map((dish) => [dish.id, dish]));
  let removed = 0;
  let changed = 0;
  const items: MenuCartItem[] = [];
  for (const item of cart) {
    const dish = byId.get(item.dishId);
    const variant = item.variantId ? dish?.variants.find(({ id }) => id === item.variantId) : null;
    const price = item.variantId
      ? variant?.priceKopecks
      : dish?.variants.length
        ? null
        : dish?.basePriceKopecks;
    if (!dish || dish.inStopList || price == null) {
      removed++;
      continue;
    }
    const variantLabel = variant?.label ?? null;
    if (
      item.priceKopecks !== price ||
      item.variantLabel !== variantLabel ||
      item.dishName !== dish.name
    )
      changed++;
    items.push({ ...item, dishName: dish.name, priceKopecks: price, variantLabel });
  }
  return { items, removed, changed };
}

export function changeMenuCartQuantity(
  cart: MenuCartItem[],
  key: string,
  delta: number,
): MenuCartItem[] {
  return cart
    .map((item) =>
      item.key === key
        ? { ...item, quantity: Math.max(0, Math.min(item.quantity + delta, 99)) }
        : item,
    )
    .filter((item) => item.quantity > 0);
}

export function menuCartTotals(cart: MenuCartItem[]): { count: number; totalKopecks: number } {
  return cart.reduce(
    (totals, item) => ({
      count: totals.count + item.quantity,
      totalKopecks: totals.totalKopecks + item.priceKopecks * item.quantity,
    }),
    { count: 0, totalKopecks: 0 },
  );
}
