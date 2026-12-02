import type { Prisma } from "@prisma/client";

import { getPublicUrl } from "@/lib/s3";

import { venueContactsSchema, venueThemeSchema, type VenueThemeInput } from "./validation";

export const EMPTY_VENUE_THEME: VenueThemeInput = {
  backgroundColor: "#FFFFFF",
  textColor: "#1A1A1A",
  accentColor: "#B45309",
  colorMode: "custom",
  customColors: null,
  fontKey: "cormorant-onest",
  cardDisplay: "photo",
  bannerMode: "image",
  logoKey: null,
  coverKey: null,
};

export const EMPTY_VENUE_CONTACTS = {
  address: "",
  phone: "",
  workingHours: "",
  wifiSsid: "",
  wifiPassword: "",
  telegram: "",
  vk: "",
  whatsapp: "",
  yandexMaps: "",
  twoGis: "",
  about: "",
};

function isJsonObject(value: Prisma.JsonValue): value is Prisma.JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizeVenueTheme(value: Prisma.JsonValue) {
  const candidate = isJsonObject(value) ? { ...EMPTY_VENUE_THEME, ...value } : EMPTY_VENUE_THEME;
  const parsed = venueThemeSchema.safeParse(candidate);
  return parsed.success ? parsed.data : EMPTY_VENUE_THEME;
}

export function normalizeVenueContacts(value: Prisma.JsonValue) {
  const candidate = isJsonObject(value)
    ? { ...EMPTY_VENUE_CONTACTS, ...value }
    : EMPTY_VENUE_CONTACTS;
  const parsed = venueContactsSchema.safeParse(candidate);
  return parsed.success ? parsed.data : EMPTY_VENUE_CONTACTS;
}

export function venueImageUrl(key: string | null): string | null {
  if (!key) return null;
  try {
    return getPublicUrl(key);
  } catch {
    return null;
  }
}
