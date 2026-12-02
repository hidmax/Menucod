import type { WeightUnit } from "@prisma/client";

export type ChefVariant = {
  label: string;
  priceKopecks: number;
  weightValue: number | null;
  weightUnit: WeightUnit | null;
};

export type ChefItemDto = {
  id: string;
  imageUrl: string | null;
  sortOrder: number;
  name: string;
  category: string;
  description: string;
  composition: string;
  priceKopecks: number | null;
  weightValue: number | null;
  weightUnit: WeightUnit | null;
  calories: number | null;
  proteins: number | null;
  fats: number | null;
  carbs: number | null;
  spiciness: number;
  allergens: string[];
  variants: ChefVariant[];
  filledAt: Date | string | null;
};
