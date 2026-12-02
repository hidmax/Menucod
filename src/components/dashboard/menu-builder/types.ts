export type WeightUnit = "G" | "ML" | "PCS";

export type MenuCategory = {
  id: string;
  name: string;
  iconKey: string | null;
  iconImageKey: string | null;
  iconImageUrl: string | null;
  sortOrder: number;
  isActive: boolean;
  dishCount: number;
};

export type MenuVariant = {
  id: string;
  label: string;
  priceKopecks: number;
  weightValues: number[];
  weightUnit: WeightUnit | null;
  sortOrder: number;
};

export type MenuDish = {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  imageKey: string | null;
  basePriceKopecks: number | null;
  weightValues: number[];
  weightUnit: WeightUnit | null;
  calories: number | null;
  proteins: number | null;
  fats: number | null;
  carbs: number | null;
  spiciness: number;
  allergens: string[];
  inStopList: boolean;
  sortOrder: number;
  category: { name: string };
  variants: MenuVariant[];
};

export type DragKind = "dish" | "category" | null;

/** Идентификаторы сортируемых элементов: у разделов и блюд разные префиксы. */
export const categoryDndId = (id: string) => `cat:${id}`;
export const dishDndId = (id: string) => `dish:${id}`;
