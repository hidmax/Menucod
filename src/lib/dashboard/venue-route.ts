import type { NavKey } from "@/lib/dashboard/nav";

export type VenueOption = {
  id: string;
  name: string;
  slug: string;
};

const VENUE_ROUTE = /^\/dashboard\/venues\/([^/]+)\//;

export function getSelectedVenueId(pathname: string, queryVenueId: string | null): string {
  const candidate = pathname.match(VENUE_ROUTE)?.[1] ?? queryVenueId;
  return candidate && /^[a-z0-9_-]{1,64}$/i.test(candidate) ? candidate : "";
}

/** Страницы, где панель заведения имеет смысл: маршрут заведения и главная с ?venueId. */
export function isVenueContextPath(pathname: string): boolean {
  return VENUE_ROUTE.test(pathname) || pathname === "/dashboard";
}

export function topLevelHref(key: NavKey): string {
  switch (key) {
    case "overview":
      return "/dashboard";
    case "organizations":
      return "/dashboard/organizations";
    case "staff":
      return "/dashboard/staff";
    case "billing":
      return "/dashboard/billing";
    case "audit":
      return "/dashboard/audit";
    default:
      return "/dashboard";
  }
}

export function isTopLevelActive(key: NavKey, pathname: string): boolean {
  if (key === "overview") return pathname === "/dashboard";
  const href = topLevelHref(key);
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function venueNavHref(venueId: string, key: NavKey): string {
  return `/dashboard/venues/${venueId}/${key}`;
}

export function isVenueNavActive(venueId: string, key: NavKey, pathname: string): boolean {
  const href = venueNavHref(venueId, key);
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function publicMenuUrl(appUrl: string, slug: string): string {
  return `${appUrl}/r/${encodeURIComponent(slug)}`;
}
