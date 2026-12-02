import { z } from "zod";

import {
  MENU_CARD_DISPLAY_KEYS,
  MENU_COLOR_MODES,
  MENU_FONT_KEYS,
  MENU_THEME_PRESETS,
} from "@/lib/menu/theme";

const RESERVED_VENUE_SLUGS = new Set([
  "admin",
  "api",
  "c",
  "chef",
  "dashboard",
  "r",
  "auth",
  "login",
  "register",
  "uploads",
  "privacy",
  "forgot-password",
  "reset-password",
  "_next",
]);

export const venueSlugSchema = z
  .string()
  .trim()
  .min(1, "Укажите slug.")
  .max(48, "Slug не должен быть длиннее 48 символов.")
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Используйте только строчные латинские буквы, цифры и одиночные дефисы.",
  )
  .refine((slug) => !RESERVED_VENUE_SLUGS.has(slug), "Этот slug зарезервирован системой.");

export const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Укажите HEX-цвет в формате #RRGGBB.")
  .transform((color) => color.toUpperCase());

const nameSchema = z.string().trim().min(2, "Введите не менее 2 символов.").max(120);

export const organizationInputSchema = z.object({
  name: nameSchema,
  inn: z
    .string()
    .trim()
    .max(12)
    .refine(
      (value) => value === "" || /^\d{10}(?:\d{2})?$/.test(value),
      "ИНН должен содержать 10 или 12 цифр.",
    )
    .transform((value) => value || null),
});

export const venueCreateSchema = z.object({
  name: nameSchema,
  slug: venueSlugSchema,
  organizationId: z.string().trim().min(1).max(64),
});

const optionalWebUrl = z
  .string()
  .trim()
  .max(500)
  .refine(
    (value) => value === "" || /^https?:\/\/[^\s]+$/i.test(value),
    "Ссылка должна начинаться с http:// или https://.",
  );

const customColorsSchema = z.object({
  backgroundColor: hexColorSchema,
  textColor: hexColorSchema,
  accentColor: hexColorSchema,
});

export const venueThemeSchema = z
  .object({
    /** light и dark — готовые темы с фиксированными цветами; custom — свои цвета (customColors). */
    colorMode: z.enum(MENU_COLOR_MODES).default("custom"),
    customColors: customColorsSchema.nullable().default(null),
    backgroundColor: hexColorSchema,
    textColor: hexColorSchema,
    accentColor: hexColorSchema,
    fontKey: z.enum(MENU_FONT_KEYS).default("pt-sans"),
    cardDisplay: z.enum(MENU_CARD_DISPLAY_KEYS).default("photo"),
    /** image — баннеры целиком; logo — баннеры служат фоном для логотипа с прозрачным фоном. */
    bannerMode: z.enum(["image", "logo"]).default("image"),
    logoKey: z.string().trim().max(200).nullable(),
    /** Главный баннер. */
    coverKey: z.string().trim().max(200).nullable(),
  })
  .transform((theme): typeof theme => {
    if (theme.colorMode === "custom") {
      const colors = {
        backgroundColor: theme.backgroundColor,
        textColor: theme.textColor,
        accentColor: theme.accentColor,
      };
      return { ...theme, customColors: colors };
    }
    const preset = MENU_THEME_PRESETS[theme.colorMode];
    return {
      ...theme,
      backgroundColor: preset.backgroundColor,
      textColor: preset.textColor,
      accentColor: preset.accentColor,
    };
  });

export const venueContactsSchema = z.object({
  address: z.string().trim().max(500),
  phone: z
    .string()
    .trim()
    .max(32)
    .refine((value) => value === "" || /^[+\d().\-\s]+$/.test(value), "Проверьте номер телефона."),
  workingHours: z.string().trim().max(1000),
  wifiSsid: z.string().trim().max(128),
  wifiPassword: z.string().max(128),
  telegram: optionalWebUrl,
  vk: optionalWebUrl,
  whatsapp: optionalWebUrl,
  yandexMaps: optionalWebUrl,
  twoGis: optionalWebUrl,
  /** Описание заведения для гостей: раздел «О заведении». */
  about: z.string().trim().max(1000).default(""),
});

export const venueSettingsSchema = z.object({
  name: nameSchema,
  slug: venueSlugSchema,
  organizationId: z.string().trim().min(1).max(64),
  theme: venueThemeSchema,
  contacts: venueContactsSchema,
});

export type VenueThemeInput = z.infer<typeof venueThemeSchema>;
export type VenueContactsInput = z.infer<typeof venueContactsSchema>;
