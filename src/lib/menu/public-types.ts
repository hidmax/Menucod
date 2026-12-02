import type { WeightUnit } from "@prisma/client";
import type { MenuOptions } from "./options";
import type { VenueContactsInput, VenueThemeInput } from "@/lib/venues/validation";

export type PublicMenuVenue = {
  name: string;
  slug: string;
  contacts: VenueContactsInput;
};

export type PublicMenuTheme = VenueThemeInput & {
  logoUrl: string | null;
  coverUrl: string | null;
};

export type PublicMenuCategory = {
  id: string;
  name: string;
  iconKey: string | null;
  iconImageUrl: string | null;
  sortOrder: number;
};

export type PublicMenuVariant = {
  id: string;
  label: string;
  priceKopecks: number;
  weightValues: number[];
  weightUnit: WeightUnit | null;
  sortOrder: number;
};

export type PublicMenuDish = {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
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
  variants: PublicMenuVariant[];
};

/** Команда предпросмотру в кабинете: прокрутить к разделу или открыть блюдо. Срабатывает при смене token. */
export type PreviewFocus = {
  token: number;
  categoryId?: string | null;
  dishId?: string | null;
};

export type PublicMenuViewProps = {
  venue: PublicMenuVenue;
  categories: PublicMenuCategory[];
  dishes: PublicMenuDish[];
  theme: PublicMenuTheme;
  options: MenuOptions;
  preview?: boolean;
  previewFocus?: PreviewFocus;
};
