"use client";

import { ExternalLink, Store } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { useVenueById } from "@/components/dashboard/use-venue-by-id";
import { buttonClass } from "@/components/ui/button";
import { cx } from "@/lib/cx";
import type { NavKey } from "@/lib/dashboard/nav";
import {
  getSelectedVenueId,
  isVenueContextPath,
  isVenueNavActive,
  publicMenuUrl,
  venueNavHref,
  type VenueOption,
} from "@/lib/dashboard/venue-route";

const TABS: { key: NavKey; label: string }[] = [
  { key: "settings", label: "Оформление" },
  { key: "menu", label: "Меню" },
  { key: "qr", label: "QR-код" },
];

/** Панель текущего заведения: название и быстрое переключение между оформлением и меню. */
export function VenueBar({
  venues,
  venueKeys,
  appUrl,
}: {
  venues: VenueOption[];
  venueKeys: NavKey[];
  appUrl: string;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const venueId = isVenueContextPath(pathname)
    ? getSelectedVenueId(pathname, searchParams.get("venueId"))
    : "";
  const { venue, failed } = useVenueById(venues, venueId);

  if (!venueId || venueKeys.length === 0) return null;

  const tabs = TABS.filter((tab) => venueKeys.includes(tab.key));

  return (
    <div className="order-last flex w-full min-w-0 items-center gap-2 overflow-x-auto px-1 py-1 lg:order-none lg:w-auto lg:flex-1">
      <span className="flex shrink-0 items-center gap-2 text-sm font-semibold text-fg">
        <Store aria-hidden="true" className="size-[18px] shrink-0 text-muted" strokeWidth={1.7} />
        <span className="max-w-[14rem] truncate">
          {venue?.name ?? (failed ? "Заведение" : "Загрузка…")}
        </span>
      </span>
      <nav aria-label="Страницы заведения" className="flex shrink-0 items-center gap-1">
        {tabs.map(({ key, label }) => {
          const active = isVenueNavActive(venueId, key, pathname);
          return (
            <Link
              key={key}
              href={venueNavHref(venueId, key)}
              aria-current={active ? "page" : undefined}
              className={cx(
                "inline-flex h-10 items-center rounded-xl px-3 text-sm whitespace-nowrap transition-colors",
                active
                  ? "bg-primary font-medium text-white"
                  : "text-muted hover:bg-surface-2 hover:text-fg",
              )}
            >
              {label}
            </Link>
          );
        })}
      </nav>
      {venue ? (
        <a
          href={publicMenuUrl(appUrl, venue.slug)}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClass({ variant: "secondary" })}
        >
          Открыть меню
          <ExternalLink aria-hidden="true" className="size-4" />
        </a>
      ) : null}
    </div>
  );
}
