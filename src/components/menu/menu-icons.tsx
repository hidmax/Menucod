import {
  Apple,
  Beer,
  Beef,
  CakeSlice,
  Candy,
  Carrot,
  ChefHat,
  Cherry,
  Citrus,
  Coffee,
  Cookie,
  CookingPot,
  Croissant,
  CupSoda,
  Drumstick,
  Egg,
  Fish,
  Flame,
  GlassWater,
  Grape,
  IceCreamCone,
  Martini,
  Milk,
  Pizza,
  Salad,
  Sandwich,
  Soup,
  Utensils,
  Wheat,
  Wine,
} from "lucide-react";
import type { ComponentType } from "react";

import {
  ColdStartersIcon,
  DessertIcon,
  GrillIcon,
  HotDishesIcon,
  HotStartersIcon,
  JamIcon,
  MezeIcon,
  PastaIcon,
  PiesIcon,
  SaladBowlIcon,
  SauceIcon,
  SidesIcon,
  SoupBowlIcon,
} from "./drawn-icons";

type MenuIconComponent = ComponentType<{
  className?: string;
  "aria-hidden"?: boolean | "true" | "false";
}>;

export const MENU_CATEGORY_ICONS: Record<string, { label: string; Icon: MenuIconComponent }> = {
  apple: { label: "Фрукты", Icon: Apple },
  beer: { label: "Пиво", Icon: Beer },
  beef: { label: "Говядина", Icon: Beef },
  cake: { label: "Торт", Icon: CakeSlice },
  candy: { label: "Сладости", Icon: Candy },
  carrot: { label: "Овощи", Icon: Carrot },
  chef: { label: "Шеф", Icon: ChefHat },
  cherry: { label: "Ягоды", Icon: Cherry },
  coffee: { label: "Кофе", Icon: Coffee },
  cookie: { label: "Печенье", Icon: Cookie },
  croissant: { label: "Выпечка", Icon: Croissant },
  cup: { label: "Напитки", Icon: CupSoda },
  citrus: { label: "Цитрусы", Icon: Citrus },
  drumstick: { label: "Птица", Icon: Drumstick },
  egg: { label: "Яйца", Icon: Egg },
  fish: { label: "Рыба", Icon: Fish },
  flame: { label: "Острое", Icon: Flame },
  glass: { label: "Вода", Icon: GlassWater },
  grape: { label: "Виноград", Icon: Grape },
  "ice-cream": { label: "Мороженое", Icon: IceCreamCone },
  martini: { label: "Коктейли", Icon: Martini },
  milk: { label: "Молочные", Icon: Milk },
  pizza: { label: "Пицца", Icon: Pizza },
  salad: { label: "Салаты", Icon: Salad },
  sandwich: { label: "Сэндвичи", Icon: Sandwich },
  soup: { label: "Супы", Icon: Soup },
  utensils: { label: "Блюда", Icon: Utensils },
  wheat: { label: "Злаки", Icon: Wheat },
  wine: { label: "Вино", Icon: Wine },
  "cooking-pot": { label: "Горячее", Icon: CookingPot },
  meze: { label: "Мезе", Icon: MezeIcon },
  "cold-starters": { label: "Холодные закуски", Icon: ColdStartersIcon },
  "salad-bowl": { label: "Салаты", Icon: SaladBowlIcon },
  "hot-starters": { label: "Горячие закуски", Icon: HotStartersIcon },
  "soup-bowl": { label: "Супы", Icon: SoupBowlIcon },
  "hot-dishes": { label: "Горячие блюда", Icon: HotDishesIcon },
  pasta: { label: "Пасты", Icon: PastaIcon },
  grill: { label: "Мангал", Icon: GrillIcon },
  pies: { label: "Мучные изделия", Icon: PiesIcon },
  sides: { label: "Гарниры", Icon: SidesIcon },
  dessert: { label: "Десерты", Icon: DessertIcon },
  jam: { label: "Домашнее варенье", Icon: JamIcon },
  sauces: { label: "Соусы", Icon: SauceIcon },
};

/** Старые значки, которые заменил нарисованный набор: у существующих разделов работают, в выборе не показываются. */
export const SUPERSEDED_ICON_KEYS: readonly string[] = ["soup", "salad"];

/** Набор, нарисованный под разделы меню: в админке показывается первым, в порядке меню. */
export const DRAWN_CATEGORY_ICON_KEYS = [
  "meze",
  "cold-starters",
  "salad-bowl",
  "hot-starters",
  "soup-bowl",
  "hot-dishes",
  "pasta",
  "grill",
  "pies",
  "sides",
  "dessert",
  "jam",
  "sauces",
] as const;

export function MenuCategoryIcon({
  iconKey,
  className = "size-4",
}: {
  iconKey: string | null;
  className?: string;
}) {
  const Icon = iconKey ? MENU_CATEGORY_ICONS[iconKey]?.Icon : undefined;
  return Icon ? (
    <Icon aria-hidden="true" className={className} />
  ) : (
    <Utensils aria-hidden="true" className={className} />
  );
}
