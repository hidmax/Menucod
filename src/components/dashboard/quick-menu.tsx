"use client";

import { ChevronRight, ExternalLink, Menu, Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";

import { NAV_ICONS } from "@/components/dashboard/nav-icons";
import { useVenueById } from "@/components/dashboard/use-venue-by-id";
import { cx } from "@/lib/cx";
import { NAV_LABELS, type NavGroup, type NavKey } from "@/lib/dashboard/nav";
import {
  getSelectedVenueId,
  isTopLevelActive,
  isVenueNavActive,
  publicMenuUrl,
  topLevelHref,
  venueNavHref,
  type VenueOption,
} from "@/lib/dashboard/venue-route";

const PLATFORM_KEYS: NavKey[] = ["staff", "billing", "audit"];

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled])";

const ITEM_BASE = "flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors";

function itemTone(active: boolean): string {
  return active
    ? "bg-primary font-medium text-white"
    : "text-muted hover:bg-surface-2 hover:text-fg";
}

function SectionTitle({ children }: { children: string }) {
  return (
    <h3 className="mb-1.5 px-3 text-[11px] font-semibold tracking-[0.14em] text-faint uppercase">
      {children}
    </h3>
  );
}

function TopLevelLinks({ keys, pathname }: { keys: NavKey[]; pathname: string }) {
  return (
    <ul className="flex flex-col gap-0.5">
      {keys.map((key) => {
        const { label, tip } = NAV_LABELS[key];
        const Icon = NAV_ICONS[key];
        const active = isTopLevelActive(key, pathname);
        return (
          <li key={key}>
            <Link
              href={topLevelHref(key)}
              title={tip}
              aria-current={active ? "page" : undefined}
              className={cx(ITEM_BASE, itemTone(active))}
            >
              <Icon aria-hidden="true" className="size-[18px] shrink-0" strokeWidth={1.7} />
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function QuickMenu({
  groups,
  venues,
  pageCount,
  appUrl,
  roleHint,
}: {
  groups: NavGroup[];
  venues: VenueOption[];
  pageCount: number;
  appUrl: string;
  roleHint: string;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const selectedVenueId = getSelectedVenueId(pathname, searchParams.get("venueId"));

  const [open, setOpen] = useState(false);
  const [lastPathname, setLastPathname] = useState(pathname);
  if (lastPathname !== pathname) {
    setLastPathname(pathname);
    setOpen(false);
  }

  const [morePages, setMorePages] = useState<VenueOption[]>([]);
  const [loadedPage, setLoadedPage] = useState(1);
  const [totalPages, setTotalPages] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState("");
  const [expandedOverrides, setExpandedOverrides] = useState<Record<string, boolean>>({});

  const buttonRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const loaded = [...venues, ...morePages.filter((more) => !venues.some((v) => v.id === more.id))];
  const pages = totalPages ?? pageCount;
  const { venue: selectedVenue, failed: selectedFailed } = useVenueById(loaded, selectedVenueId);
  const allVenues =
    selectedVenue && !loaded.some((venue) => venue.id === selectedVenue.id)
      ? [selectedVenue, ...loaded]
      : loaded;
  const normalizedQuery = query.trim().toLowerCase();
  const visibleVenues = normalizedQuery
    ? allVenues.filter(
        (venue) =>
          venue.name.toLowerCase().includes(normalizedQuery) ||
          venue.slug.toLowerCase().includes(normalizedQuery),
      )
    : allVenues;

  const venueGroup = groups.find((group) => group.venueScoped);
  const topKeys = groups
    .filter((group) => !group.venueScoped)
    .flatMap((group) => group.keys)
    .filter((key) => !PLATFORM_KEYS.includes(key));
  const platformKeys = groups
    .filter((group) => !group.venueScoped)
    .flatMap((group) => group.keys)
    .filter((key) => PLATFORM_KEYS.includes(key));

  useEffect(() => {
    if (!open) return;
    const button = buttonRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      const focusable = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      if (!panelRef.current.contains(active)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      button?.focus();
    };
  }, [open]);

  async function loadMore() {
    const nextPage = loadedPage + 1;
    setPending(true);
    setLoadError(false);
    try {
      const response = await fetch(`/api/dashboard/venues?page=${nextPage}`);
      if (!response.ok) throw new Error("Venue list failed");
      const { data, pagination } = (await response.json()) as {
        data: VenueOption[];
        pagination: { page: number; pages: number };
      };
      setMorePages((current) => [
        ...current,
        ...data
          .map(({ id, name, slug }) => ({ id, name, slug }))
          .filter((venue) => !current.some((item) => item.id === venue.id)),
      ]);
      setLoadedPage(pagination.page);
      setTotalPages(pagination.pages);
    } catch {
      setLoadError(true);
    } finally {
      setPending(false);
    }
  }

  function closeOnLinkClick(event: ReactMouseEvent) {
    if ((event.target as HTMLElement).closest("a")) setOpen(false);
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label="Быстрое меню"
        aria-expanded={open}
        aria-controls="quick-menu"
        onClick={() => setOpen((value) => !value)}
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-line-strong bg-surface-2 text-fg transition-colors hover:bg-raised"
      >
        <Menu aria-hidden="true" className="size-5" strokeWidth={1.8} />
      </button>

      <div
        aria-hidden="true"
        onClick={() => setOpen(false)}
        className={cx(
          "fixed inset-0 z-50 bg-black/60 motion-safe:transition-opacity motion-safe:duration-200",
          open ? "opacity-100" : "pointer-events-none invisible opacity-0",
        )}
      />

      <div
        ref={panelRef}
        id="quick-menu"
        role="dialog"
        aria-modal="true"
        aria-label="Быстрое меню"
        aria-hidden={!open}
        inert={!open}
        className={cx(
          "fixed inset-y-0 left-0 z-50 flex w-[min(360px,calc(100vw-2.5rem))] flex-col border-r border-line-strong bg-raised shadow-2xl motion-safe:transition-[transform,visibility] motion-safe:duration-200",
          open ? "translate-x-0" : "invisible -translate-x-full",
        )}
      >
        <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-line px-4">
          <span className="text-sm font-semibold text-fg">Быстрое меню</span>
          <button
            ref={closeRef}
            type="button"
            onClick={() => setOpen(false)}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-fg"
          >
            <X aria-hidden="true" className="size-4" />
            Закрыть
          </button>
        </div>

        <nav
          aria-label="Разделы кабинета"
          onClick={closeOnLinkClick}
          className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3 py-4"
        >
          {topKeys.length > 0 ? <TopLevelLinks keys={topKeys} pathname={pathname} /> : null}

          {venueGroup ? (
            <section>
              <SectionTitle>Заведения</SectionTitle>
              <div className="relative mb-2">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  aria-label="Поиск по заведениям"
                  placeholder="Найти заведение"
                  className="h-10 w-full rounded-xl border border-line-strong bg-surface-2 pr-3 pl-9 text-sm text-fg transition-colors outline-none placeholder:text-faint hover:border-faint focus:border-primary focus:ring-2 focus:ring-primary/30"
                />
              </div>
              <ul aria-label="Переключатель заведений" className="flex flex-col gap-1">
                {visibleVenues.map((venue) => {
                  const selected = venue.id === selectedVenueId;
                  const expanded = expandedOverrides[venue.id] ?? selected;
                  return (
                    <li
                      key={venue.id}
                      className={cx(
                        "rounded-xl",
                        selected && "bg-primary-soft/50 ring-1 ring-primary/40",
                      )}
                    >
                      <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={() =>
                          setExpandedOverrides((current) => ({
                            ...current,
                            [venue.id]: !expanded,
                          }))
                        }
                        className={cx(
                          "flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors",
                          selected
                            ? "font-medium text-fg"
                            : "text-muted hover:bg-surface-2 hover:text-fg",
                        )}
                      >
                        <ChevronRight
                          aria-hidden="true"
                          className={cx(
                            "size-4 shrink-0 transition-transform",
                            expanded && "rotate-90",
                          )}
                        />
                        <span className="min-w-0 flex-1 truncate">{venue.name}</span>
                      </button>
                      {expanded ? (
                        <ul className="mr-1 mb-1 ml-5 flex flex-col gap-0.5 border-l border-line pl-2">
                          {venueGroup.keys.map((key) => {
                            const { label, tip } = NAV_LABELS[key];
                            const Icon = NAV_ICONS[key];
                            const active = isVenueNavActive(venue.id, key, pathname);
                            return (
                              <li key={key}>
                                <Link
                                  href={venueNavHref(venue.id, key)}
                                  title={tip}
                                  aria-current={active ? "page" : undefined}
                                  className={cx(ITEM_BASE, "min-h-10 rounded-lg", itemTone(active))}
                                >
                                  <Icon
                                    aria-hidden="true"
                                    className="size-[18px] shrink-0"
                                    strokeWidth={1.7}
                                  />
                                  {label}
                                </Link>
                              </li>
                            );
                          })}
                          <li>
                            <a
                              href={publicMenuUrl(appUrl, venue.slug)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={cx(ITEM_BASE, "min-h-10 rounded-lg", itemTone(false))}
                            >
                              <ExternalLink
                                aria-hidden="true"
                                className="size-[18px] shrink-0"
                                strokeWidth={1.7}
                              />
                              Открыть меню гостя
                            </a>
                          </li>
                        </ul>
                      ) : null}
                    </li>
                  );
                })}
                {visibleVenues.length === 0 ? (
                  <li className="px-3 py-2 text-xs text-muted">
                    {normalizedQuery
                      ? "Среди загруженных заведений ничего не найдено."
                      : "Заведений пока нет."}
                  </li>
                ) : null}
              </ul>
              {pages > loadedPage ? (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => void loadMore()}
                  className="mt-2 flex h-10 w-full items-center justify-center rounded-xl border border-line-strong bg-surface-2 text-sm text-fg transition-colors hover:bg-surface disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {pending ? "Загружаем…" : "Показать ещё"}
                </button>
              ) : null}
              {loadError || selectedFailed ? (
                <p role="alert" className="mt-2 px-1 text-xs text-danger">
                  {loadError
                    ? "Не удалось загрузить заведения."
                    : "Не удалось загрузить выбранное заведение."}
                </p>
              ) : null}
            </section>
          ) : null}

          {platformKeys.length > 0 ? (
            <section>
              <SectionTitle>Платформа</SectionTitle>
              <TopLevelLinks keys={platformKeys} pathname={pathname} />
            </section>
          ) : null}
        </nav>

        <p className="m-3 shrink-0 rounded-xl border border-line bg-surface p-3 text-xs leading-5 text-muted">
          {roleHint}
        </p>
      </div>
    </>
  );
}
