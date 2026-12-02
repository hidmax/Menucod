"use client";

import {
  AlignJustify,
  ArrowUp,
  BellRing,
  Flame,
  House,
  Info,
  LayoutGrid,
  MapPin,
  Minus,
  Phone,
  Plus,
  Search,
  X,
} from "lucide-react";
import Image from "next/image";

import { Children, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { ALLERGENS } from "@/lib/menu/validation";
import { MENU_FONT_OPTIONS, menuPaletteVars } from "@/lib/menu/theme";
import {
  addMenuCartItem,
  changeMenuCartQuantity,
  MAX_CART_LINES,
  menuCartKey,
  menuCartStorageKey,
  menuCartTotals,
  parseMenuCart,
  reconcileMenuCart,
  type MenuCartDish,
  type MenuCartItem,
} from "@/lib/menu/cart";
import { formatKopecks, publicDishPriceLabel } from "@/lib/menu/public-format";
import { normalizeMenuSearch } from "@/lib/menu/money";
import type { MenuOptions } from "@/lib/menu/options";
import type {
  PublicMenuCategory,
  PublicMenuDish,
  PublicMenuVariant,
  PublicMenuVenue,
  PublicMenuViewProps,
} from "@/lib/menu/public-types";

import { dishCardLayouts, type DishCardLayout } from "./dish-layout";
import { MenuCategoryIcon } from "./menu-icons";
import { useHistoryLayers } from "./use-history-layers";
import { weightLabel } from "./weight-label";
import "./public-menu.css";

const ALLERGEN_LABELS = new Map<string, string>(ALLERGENS.map(({ key, label }) => [key, label]));
const ICON_STROKE = 1.6;
/** Доля высоты ленты просмотра сверху: блюдо на этой линии считается текущим. */
const READING_LINE = 0.1;

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

function cartChangesMessage({ removed, changed }: { removed: number; changed: number }) {
  return [
    removed ? "Недоступные позиции убраны из списка." : "",
    changed ? "Данные блюд и итог пересчитаны по актуальному меню." : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function displayWeight(values: readonly number[], unit: string | null): string | null {
  return weightLabel(values, unit);
}

function positionCountLabel(count: number): string {
  const remainder100 = count % 100;
  const remainder10 = count % 10;
  if (remainder100 >= 11 && remainder100 <= 14) return "позиций";
  if (remainder10 === 1) return "позиция";
  if (remainder10 >= 2 && remainder10 <= 4) return "позиции";
  return "позиций";
}

function sortedVariants(dish: PublicMenuDish): PublicMenuVariant[] {
  return dish.variants.slice().sort((left, right) => left.sortOrder - right.sortOrder);
}

function foldSearch(value: string): string {
  return value.toLocaleLowerCase("ru-RU").replaceAll("ё", "е");
}

function Highlight({ text, query }: { text: string; query: string }) {
  const index = query ? foldSearch(text).indexOf(query) : -1;
  if (index < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, index)}
      <mark>{text.slice(index, index + query.length)}</mark>
      {text.slice(index + query.length)}
    </>
  );
}

function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [active]);
}

export function PublicMenuView({
  venue,
  categories,
  dishes,
  theme,
  options,
  preview = false,
  previewFocus,
}: PublicMenuViewProps) {
  const storageKey = menuCartStorageKey(venue.slug);
  const [cart, setCart] = useState<MenuCartItem[]>([]);
  const [loadedStorageKey, setLoadedStorageKey] = useState<string | null>(null);
  const [cartNotice, setCartNotice] = useState("");
  const [cartError, setCartError] = useState("");
  const [checkingCart, setCheckingCart] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [viewChoice, setViewChoice] = useState<"list" | "grid">("grid");
  const [activeDish, setActiveDish] = useState<PublicMenuDish | null>(null);
  const [variantChoice, setVariantChoice] = useState<Record<string, string>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [venueInfoOpen, setVenueInfoOpen] = useState(false);
  const [copyMessage, setCopyMessage] = useState("");
  const [toast, setToast] = useState("");

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const returnDishRef = useRef<string | null>(null);
  const liveDishRef = useRef<string | null>(null);
  const [seenFocusToken, setSeenFocusToken] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      try {
        const saved = preview ? [] : parseMenuCart(window.localStorage.getItem(storageKey));
        const current = reconcileMenuCart(saved, dishes);
        setCart(current.items);
        setCartNotice(cartChangesMessage(current));
      } catch {
        setCart([]);
      }
      setLoadedStorageKey(storageKey);
    });
    return () => {
      active = false;
    };
  }, [dishes, preview, storageKey]);

  useEffect(() => {
    if (loadedStorageKey !== storageKey || preview) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(cart));
    } catch {
      // Private browsing and storage quotas may disable localStorage.
    }
  }, [cart, loadedStorageKey, preview, storageKey]);

  useEffect(
    () => () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    },
    [],
  );

  const visibleDishes = useMemo(() => dishes.filter((dish) => !dish.inStopList), [dishes]);
  const visibleCategories = useMemo(
    () =>
      categories.filter((category) =>
        visibleDishes.some((dish) => dish.categoryId === category.id),
      ),
    [categories, visibleDishes],
  );
  const categoryById = useMemo(
    () => new Map(categories.map((category) => [category.id, category])),
    [categories],
  );
  const navDishes = useMemo(
    () =>
      visibleCategories.flatMap((category) =>
        visibleDishes
          .filter((dish) => dish.categoryId === category.id)
          .sort((left, right) => left.sortOrder - right.sortOrder),
      ),
    [visibleCategories, visibleDishes],
  );

  const { count: cartCount, totalKopecks: cartTotal } = menuCartTotals(cart);
  const menuInteractive = preview || loadedStorageKey === storageKey;
  const palette = menuPaletteVars(theme);
  const logoMode = theme.bannerMode === "logo" && Boolean(theme.logoUrl);
  const font = MENU_FONT_OPTIONS.find(({ key }) => key === theme.fontKey) ?? MENU_FONT_OPTIONS[0];
  const variantsByDish = useMemo(
    () => new Map(navDishes.map((dish) => [dish.id, sortedVariants(dish)])),
    [navDishes],
  );
  const dishById = useMemo(() => new Map(dishes.map((dish) => [dish.id, dish])), [dishes]);
  const feedDishes =
    activeDish && !navDishes.some(({ id }) => id === activeDish.id) ? [activeDish] : navDishes;

  function qtyOf(dishId: string, variant: string | null): number {
    return cart.find((item) => item.key === menuCartKey(dishId, variant))?.quantity ?? 0;
  }

  function showToast(message: string) {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(""), 1800);
  }

  function openDish(dish: PublicMenuDish) {
    liveDishRef.current = dish.id;
    setActiveDish(dish);
  }

  function dishVariants(dish: PublicMenuDish): PublicMenuVariant[] {
    return variantsByDish.get(dish.id) ?? sortedVariants(dish);
  }

  function chosenVariant(dish: PublicMenuDish): PublicMenuVariant | null {
    const variants = dishVariants(dish);
    return variants.find(({ id }) => id === variantChoice[dish.id]) ?? variants[0] ?? null;
  }

  if (preview && previewFocus && previewFocus.token !== seenFocusToken) {
    setSeenFocusToken(previewFocus.token);
    const target = previewFocus.dishId
      ? dishes.find((dish) => dish.id === previewFocus.dishId && !dish.inStopList)
      : undefined;
    if (target) setActiveDish(target);
    else setActiveDish(null);
  }

  function scrollPreviewTo(categoryId: string | null | undefined) {
    const scroller = rootRef.current?.closest<HTMLElement>("[data-preview-scroll]");
    if (!scroller) return false;
    const section = categoryId
      ? rootRef.current?.querySelector<HTMLElement>(`#menu-category-${CSS.escape(categoryId)}`)
      : null;
    const zoom = scroller.getBoundingClientRect().height / scroller.clientHeight || 1;
    const offset = section
      ? scroller.scrollTop +
        (section.getBoundingClientRect().top - scroller.getBoundingClientRect().top) / zoom -
        64
      : 0;
    scroller.scrollTo({ top: Math.max(0, offset), behavior: "smooth" });
    return true;
  }

  useEffect(() => {
    if (!preview || !previewFocus || previewFocus.dishId) return;
    scrollPreviewTo(previewFocus.categoryId);
    // scrollPreviewTo only reads refs; the focus token is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview, previewFocus?.token]);

  function addToCart(
    dish: PublicMenuDish,
    selectedPriceKopecks: number,
    variant: { id: string; label: string } | null,
  ) {
    if (checkingCart || loadedStorageKey !== storageKey) return;
    if (cart.length >= MAX_CART_LINES && qtyOf(dish.id, variant?.id ?? null) === 0) {
      setCartNotice("Достигнут предел списка. Удалите позицию, чтобы добавить новую.");
      setActiveDish(null);
      return;
    }
    if (!activeDish && qtyOf(dish.id, variant?.id ?? null) === 0) {
      showToast(`«${dish.name}» в вашем выборе`);
    }
    setCart((current) =>
      addMenuCartItem(current, {
        dishId: dish.id,
        dishName: dish.name,
        variantId: variant?.id ?? null,
        variantLabel: variant?.label ?? null,
        priceKopecks: selectedPriceKopecks,
      }),
    );
  }

  async function checkCart() {
    if (checkingCart) return;
    setCheckingCart(true);
    setCartError("");
    setCartOpen(true);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    try {
      const ids = [...new Set(cart.map(({ dishId }) => dishId))];
      const query = new URLSearchParams(ids.map((id) => ["dish", id]));
      const response = await fetch(
        `/api/public/menu/${encodeURIComponent(venue.slug)}/cart?${query}`,
        { cache: "no-store", signal: controller.signal },
      );
      if (!response.ok) throw new Error("Cart check failed");
      const { dishes: latest }: { dishes: MenuCartDish[] } = await response.json();
      const next = reconcileMenuCart(cart, latest);
      setCart(next.items);
      setCartNotice(cartChangesMessage(next));
    } catch {
      setCartError("Не удалось проверить актуальность меню. Попробуйте ещё раз.");
    } finally {
      clearTimeout(timeout);
      setCheckingCart(false);
    }
  }

  function changeQuantity(key: string, delta: number) {
    setCart((current) => changeMenuCartQuantity(current, key, delta));
  }

  function scrollToCategory(categoryId: string) {
    if (preview && scrollPreviewTo(categoryId)) return;
    document.getElementById(`menu-category-${categoryId}`)?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  function closeDishView() {
    if (!activeDish) return;
    returnDishRef.current = liveDishRef.current ?? activeDish.id;
    liveDishRef.current = null;
    setActiveDish(null);
  }

  function jumpToCategoryInFeed(categoryId: string) {
    const first = navDishes.find((dish) => dish.categoryId === categoryId);
    if (first) openDish(first);
  }

  const openLayers =
    (searchOpen ? 1 : 0) + (activeDish ? 1 : 0) + (cartOpen ? 1 : 0) + (venueInfoOpen ? 1 : 0);

  function closeLayersTo(remaining: number) {
    let open = openLayers;
    if (open > remaining && searchOpen) {
      setSearchOpen(false);
      open -= 1;
    }
    if (open > remaining && cartOpen) {
      setCartOpen(false);
      open -= 1;
    }
    if (open > remaining && venueInfoOpen) {
      setVenueInfoOpen(false);
      open -= 1;
    }
    if (open > remaining && activeDish) closeDishView();
  }

  useHistoryLayers(openLayers, closeLayersTo, !preview);

  useLayoutEffect(() => {
    const dishId = returnDishRef.current;
    if (activeDish || !dishId) return;
    returnDishRef.current = null;
    rootRef.current
      ?.querySelector<HTMLElement>(`[data-menu-dish="${CSS.escape(dishId)}"]`)
      ?.scrollIntoView({ block: "center", behavior: "instant" });
  }, [activeDish]);

  async function copyWifiPassword() {
    const password = venue.contacts.wifiPassword;
    if (!password) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(password);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = password;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.append(textarea);
        textarea.select();
        const copied = document.execCommand("copy");
        textarea.remove();
        if (!copied) throw new Error("Clipboard unavailable");
      }
      setCopyMessage("Пароль скопирован");
    } catch {
      setCopyMessage("Не удалось скопировать пароль");
    }
  }

  function dishControl(dish: PublicMenuDish) {
    if (dish.variants.length > 0) {
      return (
        <button
          type="button"
          className="add"
          disabled={!menuInteractive}
          aria-label={`Выбрать размер: ${dish.name}`}
          onClick={() => openDish(dish)}
        >
          <Plus size={18} strokeWidth={ICON_STROKE} aria-hidden="true" />
        </button>
      );
    }
    if (dish.basePriceKopecks === null) return null;
    const key = menuCartKey(dish.id, null);
    const quantity = qtyOf(dish.id, null);
    const price = dish.basePriceKopecks;
    return quantity > 0 ? (
      <Stepper
        quantity={quantity}
        name={dish.name}
        onDecrease={() => changeQuantity(key, -1)}
        onIncrease={() => addToCart(dish, price, null)}
      />
    ) : (
      <button
        type="button"
        className="add"
        disabled={!menuInteractive}
        aria-label={`Добавить в мой выбор: ${dish.name}`}
        onClick={() => addToCart(dish, price, null)}
      >
        <Plus size={18} strokeWidth={ICON_STROKE} aria-hidden="true" />
      </button>
    );
  }

  return (
    <div
      ref={rootRef}
      className={`pm public-menu public-font-${theme.fontKey}`}
      style={
        {
          ...palette,
          "--m-body": font.family,
          "--m-display": font.displayFamily,
        } as React.CSSProperties
      }
      data-preview={preview ? "true" : undefined}
    >
      <div className="app">
        <header className={cx("hero", theme.coverUrl && "has-cover", logoMode && "logo-mode")}>
          {theme.coverUrl ? (
            <Image
              src={theme.coverUrl}
              alt=""
              fill
              unoptimized
              priority
              sizes="480px"
              className="hero-bg"
            />
          ) : null}
          {logoMode && theme.logoUrl ? (
            <div className="hero-logo-wrap">
              <Image
                src={theme.logoUrl}
                alt={venue.name}
                width={640}
                height={320}
                unoptimized
                priority
                className="hero-logo-img"
              />
            </div>
          ) : (
            <h1 className="sr-only">{venue.name}</h1>
          )}
        </header>

        <div className="actions">
          <nav className="quick" aria-label="Быстрые действия">
            <QuickActions venue={venue} onInfo={() => setVenueInfoOpen(true)} preview={preview} />
          </nav>
          <div className="view" role="group" aria-label="Вид меню">
            <button
              type="button"
              className={cx("vbtn", viewChoice === "list" && "is-on")}
              aria-label="Списком"
              aria-pressed={viewChoice === "list"}
              onClick={() => setViewChoice("list")}
            >
              <AlignJustify size={18} strokeWidth={ICON_STROKE} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={cx("vbtn", viewChoice === "grid" && "is-on")}
              aria-label="Плиткой"
              aria-pressed={viewChoice === "grid"}
              onClick={() => setViewChoice("grid")}
            >
              <LayoutGrid size={18} strokeWidth={ICON_STROKE} aria-hidden="true" />
            </button>
          </div>
        </div>

        <MainMenuNav
          categories={visibleCategories}
          rootRef={rootRef}
          preview={preview}
          onScrollTo={scrollToCategory}
          onSearch={() => setSearchOpen(true)}
          searchDisabled={!menuInteractive}
        />

        <main className={cx("menu", viewChoice === "grid" && "is-grid")}>
          {!cartOpen && cartNotice ? (
            <p role="status" className="notice">
              {cartNotice}
            </p>
          ) : null}

          {visibleCategories.length ? (
            visibleCategories.map((category) => {
              const categoryDishes = visibleDishes
                .filter((dish) => dish.categoryId === category.id)
                .sort((left, right) => left.sortOrder - right.sortOrder);
              const layouts = dishCardLayouts(categoryDishes.map((dish) => Boolean(dish.imageUrl)));
              return (
                <section key={category.id} id={`menu-category-${category.id}`} className="cat">
                  <div className="cat-head">
                    <CategoryCoin iconKey={category.iconKey} imageUrl={category.iconImageUrl} />
                    <h2>{category.name}</h2>
                    <span className="count">{categoryDishes.length}</span>
                  </div>
                  <div className="list">
                    {categoryDishes.map((dish, index) => (
                      <DishRow
                        key={dish.id}
                        dish={dish}
                        layout={layouts[index]}
                        anchor
                        interactive={menuInteractive}
                        onOpen={() => openDish(dish)}
                        control={dishControl(dish)}
                      />
                    ))}
                  </div>
                </section>
              );
            })
          ) : (
            <p className="empty">Меню скоро появится.</p>
          )}
        </main>

        <footer className="foot">
          <VenueInfoCard venue={venue} />
          <p className="legal">
            Цены указаны в рублях. О наличии аллергенов уточняйте у официанта.
            <br />
            <a href="/privacy" target="_blank" rel="noopener noreferrer">
              Политика обработки персональных данных
            </a>
          </p>
        </footer>
      </div>

      {!activeDish ? (
        <MainToTop
          rootRef={rootRef}
          preview={preview}
          raised={cartCount > 0}
          onTop={() => {
            if (preview && scrollPreviewTo(null)) return;
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      ) : null}

      {cartCount > 0 ? (
        <button
          type="button"
          className="tray"
          aria-label={`Мой выбор: ${cartCount} ${positionCountLabel(cartCount)}, ${formatKopecks(cartTotal)}`}
          onClick={() => void checkCart()}
        >
          <span className="tray-count" aria-hidden="true">
            {cartCount}
          </span>
          <span className="tray-label">Мой выбор</span>
          <span className="tray-sum">{formatKopecks(cartTotal)}</span>
        </button>
      ) : null}

      {toast && !cartOpen ? (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      ) : null}

      {activeDish ? (
        <DishView
          activeId={activeDish.id}
          labelFor={(dishId) => `Блюдо: ${dishById.get(dishId)?.name ?? activeDish.name}`}
          lockScroll={!preview}
          raised={cartCount > 0}
          onClose={closeDishView}
          onLiveChange={(dishId) => {
            liveDishRef.current = dishId;
          }}
          header={(liveId) => (
            <MenuNav
              categories={visibleCategories}
              activeId={dishById.get(liveId)?.categoryId ?? activeDish.categoryId}
              onCategory={jumpToCategoryInFeed}
              onSearch={() => setSearchOpen(true)}
              searchDisabled={!menuInteractive}
            />
          )}
        >
          {feedDishes.map((dish) => {
            const variants = dishVariants(dish);
            const variant = chosenVariant(dish);
            const price = variants.length ? (variant?.priceKopecks ?? null) : dish.basePriceKopecks;
            return (
              <DishPage
                key={dish.id}
                dish={dish}
                current={dish.id === activeDish.id}
                category={categoryById.get(dish.categoryId) ?? null}
                variants={variants}
                variantId={variant?.id ?? null}
                onVariantChange={(id) => setVariantChoice((prev) => ({ ...prev, [dish.id]: id }))}
                selectedPrice={price}
                quantity={qtyOf(dish.id, variant?.id ?? null)}
                canAdd={price !== null}
                onIncrease={() => {
                  if (price === null) return;
                  addToCart(dish, price, variant ? { id: variant.id, label: variant.label } : null);
                }}
                onDecrease={() => changeQuantity(menuCartKey(dish.id, variant?.id ?? null), -1)}
                options={options}
              />
            );
          })}
        </DishView>
      ) : null}

      {cartOpen ? (
        <Sheet
          onClose={() => {
            if (!checkingCart) setCartOpen(false);
          }}
          label="Список для заказа"
          lockScroll
        >
          <h2 className="sheet-title">Мой выбор</h2>
          <div className="cart-warning" role="note">
            <span className="cart-warning-icon" aria-hidden="true">
              <BellRing size={22} strokeWidth={ICON_STROKE} />
            </span>
            <p>
              <strong>Онлайн-заказа нет</strong> — соберите список и позовите официанта
            </p>
          </div>
          {cartNotice ? (
            <p role="status" className="notice">
              {cartNotice}
            </p>
          ) : null}
          {checkingCart ? (
            <p role="status" className="muted small" style={{ marginTop: 12 }}>
              Проверяем актуальность меню…
            </p>
          ) : cartError ? (
            <div style={{ marginTop: 12 }}>
              <p role="alert">{cartError}</p>
              <button type="button" className="btn-ghost" onClick={() => void checkCart()}>
                Повторить проверку
              </button>
            </div>
          ) : cart.length ? (
            <CartPanel
              cart={cart}
              total={cartTotal}
              onChangeQuantity={changeQuantity}
              onClear={() => {
                setCart([]);
                setCartOpen(false);
                showToast("Список очищен");
              }}
            />
          ) : (
            <p className="muted" style={{ marginTop: 12 }}>
              В списке нет доступных блюд.
            </p>
          )}
        </Sheet>
      ) : null}

      {venueInfoOpen ? (
        <Sheet
          onClose={() => setVenueInfoOpen(false)}
          label="Информация о заведении"
          lockScroll={!preview}
        >
          <VenueInfo
            venue={venue}
            copyMessage={copyMessage}
            onCopyWifi={() => void copyWifiPassword()}
          />
        </Sheet>
      ) : null}

      {searchOpen ? (
        <SearchOverlay
          dishes={visibleDishes}
          categories={visibleCategories}
          lockScroll={!preview}
          onClose={() => setSearchOpen(false)}
          onOpenDish={(dish) => {
            setSearchOpen(false);
            openDish(dish);
          }}
        />
      ) : null}
    </div>
  );
}

function QuickActions({
  venue,
  onInfo,
  preview,
}: {
  venue: PublicMenuVenue;
  onInfo: () => void;
  preview: boolean;
}) {
  const { phone, yandexMaps, twoGis } = venue.contacts;
  const route = yandexMaps || twoGis;
  const inert = preview ? (event: React.MouseEvent) => event.preventDefault() : undefined;
  return (
    <>
      {phone ? (
        <a className="q" href={`tel:${phone.replace(/[^\d+]/g, "")}`} onClick={inert}>
          <Phone size={20} strokeWidth={ICON_STROKE} aria-hidden="true" />
          <span>Позвонить</span>
        </a>
      ) : null}
      {route ? (
        <a className="q" href={route} target="_blank" rel="noopener noreferrer" onClick={inert}>
          <MapPin size={20} strokeWidth={ICON_STROKE} aria-hidden="true" />
          <span>Маршрут</span>
        </a>
      ) : null}
      <button type="button" className="q" onClick={onInfo}>
        <Info size={20} strokeWidth={ICON_STROKE} aria-hidden="true" />
        <span>О заведении</span>
      </button>
    </>
  );
}

/** Лента разделов: одна и та же на главной странице и в просмотре блюда, активная вкладка всегда в зоне видимости. */
function MenuNav({
  categories,
  activeId,
  onCategory,
  onSearch,
  searchDisabled,
}: {
  categories: PublicMenuCategory[];
  activeId: string | null;
  onCategory: (categoryId: string) => void;
  onSearch: () => void;
  searchDisabled: boolean;
}) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const followedRef = useRef(false);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail || !activeId) return;
    const tab = rail.querySelector<HTMLElement>(`[data-go="${CSS.escape(activeId)}"]`);
    if (!tab) return;
    rail.scrollTo({
      left: tab.offsetLeft - rail.offsetLeft - 40,
      behavior: followedRef.current ? "smooth" : "instant",
    });
    followedRef.current = true;
  }, [activeId]);

  return (
    <nav className="sticky" aria-label="Категории меню">
      <div className="sticky-row">
        <button
          type="button"
          className="icon-btn"
          aria-label="Поиск по меню"
          disabled={searchDisabled}
          onClick={onSearch}
        >
          <Search size={20} strokeWidth={ICON_STROKE} aria-hidden="true" />
        </button>
        <div className="rail" ref={railRef}>
          {categories.map((category) => (
            <button
              key={category.id}
              type="button"
              data-go={category.id}
              className={cx("tab", activeId === category.id && "is-on")}
              aria-current={activeId === category.id ? "true" : undefined}
              onClick={() => onCategory(category.id)}
            >
              {category.name}
            </button>
          ))}
        </div>
      </div>
    </nav>
  );
}

/**
 * Лента разделов главной страницы. Следит за прокруткой сама: активный раздел хранится здесь,
 * а не в корне меню, поэтому прокрутка не перерисовывает все блюда.
 */
function MainMenuNav({
  categories,
  rootRef,
  preview,
  onScrollTo,
  onSearch,
  searchDisabled,
}: {
  categories: PublicMenuCategory[];
  rootRef: React.RefObject<HTMLDivElement | null>;
  preview: boolean;
  onScrollTo: (categoryId: string) => void;
  onSearch: () => void;
  searchDisabled: boolean;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const root = rootRef.current;
    const scroller = preview ? (root?.closest<HTMLElement>("[data-preview-scroll]") ?? null) : null;
    if (preview && !scroller) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const firstVisible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((left, right) => left.boundingClientRect.top - right.boundingClientRect.top)[0];
        if (firstVisible) setActiveId(firstVisible.target.id.replace("menu-category-", ""));
      },
      { root: scroller, rootMargin: "-72px 0px -70% 0px", threshold: 0 },
    );
    for (const category of categories) {
      const element = root?.querySelector(`#menu-category-${CSS.escape(category.id)}`);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [categories, preview, rootRef]);

  const currentId = categories.some(({ id }) => id === activeId)
    ? activeId
    : (categories[0]?.id ?? null);

  return (
    <MenuNav
      categories={categories}
      activeId={currentId}
      onCategory={(categoryId) => {
        setActiveId(categoryId);
        onScrollTo(categoryId);
      }}
      onSearch={onSearch}
      searchDisabled={searchDisabled}
    />
  );
}

/** Кнопка «Наверх» главной страницы: появляется после прокрутки, сама следит за ней. */
function MainToTop({
  rootRef,
  preview,
  raised,
  onTop,
}: {
  rootRef: React.RefObject<HTMLDivElement | null>;
  preview: boolean;
  raised: boolean;
  onTop: () => void;
}) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const scroller = preview
      ? (rootRef.current?.closest<HTMLElement>("[data-preview-scroll]") ?? null)
      : null;
    const target: HTMLElement | Window = scroller ?? window;
    const onScroll = () => setShow((scroller ? scroller.scrollTop : window.scrollY) > 480);
    onScroll();
    target.addEventListener("scroll", onScroll, { passive: true });
    return () => target.removeEventListener("scroll", onScroll);
  }, [preview, rootRef]);

  if (!show) return null;
  return (
    <button
      type="button"
      className={cx("to-top", raised && "is-raised")}
      aria-label="Наверх"
      onClick={onTop}
    >
      <ArrowUp size={22} strokeWidth={ICON_STROKE} aria-hidden="true" />
    </button>
  );
}

/**
 * Просмотр блюд: все блюда меню идут одной непрерывной вертикальной лентой, как в Instagram.
 * Листается только плавной прокруткой, следующее блюдо видно сразу под текущим.
 * Текущим считается блюдо, которое пересекает «линию чтения» у верхнего края ленты.
 * Текущее блюдо хранится здесь, а не в корне меню: прокрутка перерисовывает только шапку.
 * Баннера и крестика нет. Вернуться на главную можно кнопкой «домой» внизу слева,
 * клавишей Esc или кнопкой «назад» телефона.
 */
function DishView({
  activeId,
  labelFor,
  lockScroll,
  raised,
  header,
  onClose,
  onLiveChange,
  children,
}: {
  activeId: string;
  labelFor: (dishId: string) => string;
  lockScroll: boolean;
  raised: boolean;
  header: (liveId: string) => React.ReactNode;
  onClose: () => void;
  onLiveChange: (dishId: string) => void;
  children: React.ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const liveChangeRef = useRef(onLiveChange);
  const scrolledToRef = useRef<string | null>(null);
  const [liveId, setLiveId] = useState(activeId);
  const [syncedActiveId, setSyncedActiveId] = useState(activeId);
  const [showTop, setShowTop] = useState(false);
  const pageCount = Children.count(children);
  useScrollLock(lockScroll);

  if (syncedActiveId !== activeId) {
    setSyncedActiveId(activeId);
    setLiveId(activeId);
  }

  useEffect(() => {
    liveChangeRef.current = onLiveChange;
  });

  useLayoutEffect(() => {
    // Блюдо стало текущим от самой прокрутки: ленту не трогаем, иначе она «прилипает» к верху блюда.
    if (scrolledToRef.current === activeId) return;
    const scroller = scrollRef.current;
    const page = scroller?.querySelector<HTMLElement>(`[data-dish-id="${CSS.escape(activeId)}"]`);
    if (!scroller || !page) return;
    const box = scroller.getBoundingClientRect();
    const pageBox = page.getBoundingClientRect();
    const zoom = box.height / scroller.clientHeight || 1;
    const readingLine = box.top + box.height * READING_LINE;
    if (pageBox.top <= readingLine && pageBox.bottom > readingLine) return;
    scroller.scrollTo({
      top: scroller.scrollTop + (pageBox.top - box.top) / zoom,
      behavior: "instant",
    });
  }, [activeId]);

  useEffect(() => {
    scrollRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((left, right) => left.boundingClientRect.top - right.boundingClientRect.top)[0];
        const dishId = (visible?.target as HTMLElement | undefined)?.dataset.dishId;
        if (!dishId) return;
        scrolledToRef.current = dishId;
        setLiveId(dishId);
        liveChangeRef.current(dishId);
      },
      {
        root: scroller,
        rootMargin: `-${READING_LINE * 100}% 0px -${100 - READING_LINE * 100 - 2}% 0px`,
        threshold: 0,
      },
    );
    for (const page of scroller.querySelectorAll("[data-dish-id]")) observer.observe(page);
    return () => observer.disconnect();
  }, [pageCount]);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const onScroll = () => setShowTop(scroller.scrollTop > 480);
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <section className="dish-view" role="dialog" aria-modal="true" aria-label={labelFor(liveId)}>
      <div className="dv-head">{header(liveId)}</div>
      <div className="dv-scroll" ref={scrollRef} tabIndex={-1}>
        {children}
      </div>
      <button
        type="button"
        className={cx("to-top dv-home", raised && "is-raised")}
        aria-label="Вернуться в меню"
        onClick={onClose}
      >
        <House size={22} strokeWidth={ICON_STROKE} aria-hidden="true" />
      </button>
      {showTop ? (
        <button
          type="button"
          className={cx("to-top", raised && "is-raised")}
          aria-label="Наверх, к первому блюду"
          onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" })}
        >
          <ArrowUp size={22} strokeWidth={ICON_STROKE} aria-hidden="true" />
        </button>
      ) : null}
    </section>
  );
}

function CategoryCoin({
  iconKey,
  imageUrl = null,
}: {
  iconKey: string | null;
  imageUrl?: string | null;
}) {
  if (imageUrl) {
    return (
      <span className="coin has-img" aria-hidden="true">
        <Image src={imageUrl} alt="" width={50} height={50} unoptimized />
      </span>
    );
  }
  return (
    <span className="coin" aria-hidden="true">
      <MenuCategoryIcon iconKey={iconKey} className="" />
    </span>
  );
}

function Stepper({
  quantity,
  name,
  onDecrease,
  onIncrease,
}: {
  quantity: number;
  name: string;
  onDecrease: () => void;
  onIncrease: () => void;
}) {
  return (
    <div className="qty">
      <button type="button" aria-label={`Уменьшить количество ${name}`} onClick={onDecrease}>
        <Minus size={16} strokeWidth={2} aria-hidden="true" />
      </button>
      <b aria-live="polite">{quantity}</b>
      <button type="button" aria-label={`Увеличить количество ${name}`} onClick={onIncrease}>
        <Plus size={16} strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  );
}

function SpicyTag({ level }: { level: number }) {
  const count = Math.min(level, 3);
  return (
    <span className="tg spicy" role="img" aria-label={`Острота ${count} из 3`}>
      {Array.from({ length: count }, (_, index) => (
        <Flame key={index} size={15} strokeWidth={ICON_STROKE} aria-hidden="true" />
      ))}
    </span>
  );
}

/** Карточка блюда. Без фото остаются только название, цена и кнопка добавления (в поиске — ещё описание). */
function DishRow({
  dish,
  layout,
  anchor = false,
  interactive,
  onOpen,
  control,
  query = "",
  showDescription = false,
}: {
  dish: PublicMenuDish;
  layout: DishCardLayout;
  anchor?: boolean;
  interactive: boolean;
  onOpen: () => void;
  control: React.ReactNode;
  query?: string;
  showDescription?: boolean;
}) {
  const weight = displayWeight(dish.weightValues, dish.weightUnit);
  const withPhoto = Boolean(dish.imageUrl);
  return (
    <article className={cx("dish", layout)} data-menu-dish={anchor ? dish.id : undefined}>
      {withPhoto && dish.imageUrl ? (
        <button
          type="button"
          className="dish-img-btn"
          disabled={!interactive}
          onClick={onOpen}
          tabIndex={-1}
          aria-hidden="true"
        >
          <span className="dish-img">
            <Image
              src={dish.imageUrl}
              alt=""
              fill
              unoptimized
              loading="lazy"
              sizes="(max-width: 480px) 50vw, 240px"
            />
          </span>
        </button>
      ) : null}
      <button type="button" className="dish-text" disabled={!interactive} onClick={onOpen}>
        <span className="dish-name">
          <Highlight text={dish.name} query={query} />
        </span>
        {dish.description && (withPhoto || showDescription) ? (
          <span className="dish-desc">
            <Highlight text={dish.description} query={query} />
          </span>
        ) : null}
      </button>
      <div className="dish-foot">
        {weight ? <span className="weights">{weight}</span> : null}
        <div className="buy">
          <span className="price">{publicDishPriceLabel(dish)}</span>
          {control ? <div className="ctrl">{control}</div> : null}
        </div>
      </div>
    </article>
  );
}

function VenueInfoCard({ venue }: { venue: PublicMenuVenue }) {
  const { workingHours, address, phone } = venue.contacts;
  if (!workingHours && !address && !phone) return null;
  return (
    <section className="card info">
      <h2 className="h-sec">{venue.name}</h2>
      <dl>
        {workingHours ? (
          <div>
            <dt>Часы</dt>
            <dd>{workingHours}</dd>
          </div>
        ) : null}
        {address ? (
          <div>
            <dt>Адрес</dt>
            <dd>{address}</dd>
          </div>
        ) : null}
        {phone ? (
          <div>
            <dt>Телефон</dt>
            <dd>
              <a href={`tel:${phone.replace(/[^\d+]/g, "")}`}>{phone}</a>
            </dd>
          </div>
        ) : null}
      </dl>
    </section>
  );
}

function Sheet({
  children,
  label,
  onClose,
  lockScroll,
}: {
  children: React.ReactNode;
  label: string;
  onClose: () => void;
  lockScroll: boolean;
}) {
  const sheetRef = useRef<HTMLElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const dragRef = useRef<{ startY: number; deltaY: number; canDrag: boolean } | null>(null);
  useScrollLock(lockScroll);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    return () => previous?.focus?.({ preventScroll: true });
  }, []);

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <section
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="sheet"
        onTouchStart={(event) => {
          dragRef.current = {
            startY: event.touches[0].clientY,
            deltaY: 0,
            canDrag: (scrollRef.current?.scrollTop ?? 0) <= 0,
          };
        }}
        onTouchMove={(event) => {
          const drag = dragRef.current;
          if (!drag || !drag.canDrag || !sheetRef.current) return;
          drag.deltaY = Math.max(0, event.touches[0].clientY - drag.startY);
          sheetRef.current.style.transition = "none";
          sheetRef.current.style.transform = `translate(-50%, ${drag.deltaY}px)`;
        }}
        onTouchEnd={() => {
          const drag = dragRef.current;
          dragRef.current = null;
          const element = sheetRef.current;
          if (!drag || !element) return;
          element.style.transition = "";
          element.style.transform = "";
          if (drag.canDrag && drag.deltaY > 110) onClose();
        }}
      >
        <div className="grab" />
        <button
          ref={closeRef}
          type="button"
          className="sheet-close"
          aria-label="Закрыть"
          onClick={onClose}
        >
          <X size={18} strokeWidth={ICON_STROKE} aria-hidden="true" />
        </button>
        <div className="sheet-scroll" ref={scrollRef}>
          {children}
        </div>
      </section>
    </>
  );
}

/** Одна страница ленты просмотра: фото (если есть), название, описание, цена и добавление. */
function DishPage({
  dish,
  current,
  category,
  variants,
  variantId,
  onVariantChange,
  selectedPrice,
  quantity,
  canAdd,
  onIncrease,
  onDecrease,
  options,
}: {
  options: MenuOptions;
  dish: PublicMenuDish;
  current: boolean;
  category: PublicMenuCategory | null;
  variants: PublicMenuVariant[];
  variantId: string | null;
  onVariantChange: (value: string) => void;
  selectedPrice: number | null;
  quantity: number;
  canAdd: boolean;
  onIncrease: () => void;
  onDecrease: () => void;
}) {
  const chosen = variants.find(({ id }) => id === variantId);
  const weight =
    (chosen && displayWeight(chosen.weightValues, chosen.weightUnit)) ||
    displayWeight(dish.weightValues, dish.weightUnit);
  const nutrition = [
    ["Ккал", dish.calories, ""],
    ["Белки", dish.proteins, " г"],
    ["Жиры", dish.fats, " г"],
    ["Углеводы", dish.carbs, " г"],
  ] as const;
  const showNutrition = options.nutrition && nutrition.some(([, value]) => value !== null);
  return (
    <section className={cx("dv-page", !dish.imageUrl && "no-photo")} data-dish-id={dish.id}>
      {dish.imageUrl ? (
        <div className="ds-photo">
          <Image
            src={dish.imageUrl}
            alt=""
            width={1200}
            height={1200}
            unoptimized
            sizes="480px"
            priority={current}
            loading={current ? undefined : "lazy"}
            className="ds-photo-img"
          />
        </div>
      ) : null}
      <article className="dv-body">
        {category ? <p className="ds-cat">{category.name}</p> : null}
        <h2 className="ds-name">{dish.name}</h2>
        {dish.description ? <p className="ds-desc">{dish.description}</p> : null}
        {variants.length ? (
          <fieldset className="ds-sizes">
            <legend>Выберите размер</legend>
            {variants.map((variant) => (
              <label key={variant.id} className={cx("size", variantId === variant.id && "is-on")}>
                <input
                  type="radio"
                  name={`variant-${dish.id}`}
                  checked={variantId === variant.id}
                  onChange={() => onVariantChange(variant.id)}
                />
                <span className="dot" aria-hidden="true" />
                <span className="lbl">{variant.label}</span>
                {variant.weightValues.length > 0 && variant.weightUnit ? (
                  <span className="w">
                    {displayWeight(variant.weightValues, variant.weightUnit)}
                  </span>
                ) : null}
                <strong className="price">{formatKopecks(variant.priceKopecks)}</strong>
              </label>
            ))}
          </fieldset>
        ) : null}
        <div className="ds-foot">
          <div className="weights">
            {weight ? <span>{weight}</span> : null}
            {dish.spiciness > 0 ? <SpicyTag level={dish.spiciness} /> : null}
            {options.calories && !options.nutrition && dish.calories !== null ? (
              <span>{dish.calories} ккал</span>
            ) : null}
          </div>
          <div className="buy">
            {canAdd ? (
              <>
                <span className="price">{formatKopecks(selectedPrice ?? 0)}</span>
                <div className="ctrl">
                  {quantity > 0 ? (
                    <Stepper
                      quantity={quantity}
                      name={dish.name}
                      onDecrease={onDecrease}
                      onIncrease={onIncrease}
                    />
                  ) : (
                    <button
                      type="button"
                      className="add"
                      aria-label={`Добавить в мой выбор: ${dish.name}`}
                      onClick={onIncrease}
                    >
                      <Plus size={18} strokeWidth={ICON_STROKE} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </>
            ) : (
              <span className="price ask">Уточняйте у официанта</span>
            )}
          </div>
        </div>
        {showNutrition ? (
          <dl className="ds-nutrition" aria-label="Пищевая ценность на порцию">
            {nutrition.map(([label, value, unit]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  {value === null
                    ? "—"
                    : `${value.toLocaleString("ru-RU", { maximumFractionDigits: 1 })}${unit}`}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
        {options.allergens && dish.allergens.length ? (
          <div className="ds-allergens">
            <h4>Аллергены</h4>
            <div className="al">
              {dish.allergens.map((key) => (
                <span key={key}>{ALLERGEN_LABELS.get(key) ?? key}</span>
              ))}
            </div>
            <small>При аллергии уточните состав у официанта.</small>
          </div>
        ) : null}
      </article>
    </section>
  );
}

function CartPanel({
  cart,
  total,
  onChangeQuantity,
  onClear,
}: {
  cart: MenuCartItem[];
  total: number;
  onChangeQuantity: (key: string, delta: number) => void;
  onClear: () => void;
}) {
  return (
    <section>
      <ul className="picked">
        {cart.map((item) => (
          <li key={item.key}>
            <div className="nm">
              <b>{item.dishName}</b>
              {item.variantLabel ? <span>{item.variantLabel}</span> : null}
            </div>
            <div className="ctrl">
              <Stepper
                quantity={item.quantity}
                name={item.dishName}
                onDecrease={() => onChangeQuantity(item.key, -1)}
                onIncrease={() => onChangeQuantity(item.key, 1)}
              />
            </div>
            <span className="price">{formatKopecks(item.priceKopecks * item.quantity)}</span>
          </li>
        ))}
      </ul>
      <div className="total">
        <span>Итого</span>
        <b>{formatKopecks(total)}</b>
      </div>
      <button type="button" className="btn-ghost" onClick={onClear}>
        Очистить список
      </button>
    </section>
  );
}

function VenueInfo({
  venue,
  copyMessage,
  onCopyWifi,
}: {
  venue: PublicMenuVenue;
  copyMessage: string;
  onCopyWifi: () => void;
}) {
  const contacts = venue.contacts;
  const links = [
    ["Telegram", contacts.telegram],
    ["VK", contacts.vk],
    ["WhatsApp", contacts.whatsapp],
    ["Яндекс Карты", contacts.yandexMaps],
    ["2ГИС", contacts.twoGis],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]));
  const hasContacts =
    contacts.about ||
    contacts.address ||
    contacts.workingHours ||
    contacts.phone ||
    contacts.wifiSsid ||
    contacts.wifiPassword ||
    links.length;

  return (
    <section>
      <h2 className="sheet-title">{venue.name}</h2>
      {hasContacts ? (
        <dl className="contact-list">
          {contacts.about ? (
            <div>
              <dt>О заведении</dt>
              <dd>{contacts.about}</dd>
            </div>
          ) : null}
          {contacts.address ? (
            <div>
              <dt>Адрес</dt>
              <dd>{contacts.address}</dd>
            </div>
          ) : null}
          {contacts.workingHours ? (
            <div>
              <dt>Часы работы</dt>
              <dd>{contacts.workingHours}</dd>
            </div>
          ) : null}
          {contacts.phone ? (
            <div>
              <dt>Телефон</dt>
              <dd>
                <a href={`tel:${contacts.phone.replace(/[^\d+]/g, "")}`} className="link">
                  {contacts.phone}
                </a>
              </dd>
            </div>
          ) : null}
          {contacts.wifiSsid || contacts.wifiPassword ? (
            <div>
              <dt>Wi-Fi</dt>
              {contacts.wifiSsid ? <dd>Сеть: {contacts.wifiSsid}</dd> : null}
              {contacts.wifiPassword ? (
                <dd className="wifi-row">
                  <code>{contacts.wifiPassword}</code>
                  <button type="button" className="chip" onClick={onCopyWifi}>
                    Копировать пароль
                  </button>
                </dd>
              ) : null}
              {copyMessage ? (
                <dd role="status" className="muted small">
                  {copyMessage}
                </dd>
              ) : null}
            </div>
          ) : null}
          {links.length ? (
            <div>
              <dt>Ссылки</dt>
              <dd className="link-row">
                {links.map(([label, href]) => (
                  <a
                    key={label}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="chip"
                  >
                    {label}
                  </a>
                ))}
              </dd>
            </div>
          ) : null}
        </dl>
      ) : (
        <p className="muted" style={{ marginTop: 12 }}>
          Заведение пока не добавило контактную информацию.
        </p>
      )}
    </section>
  );
}

function SearchOverlay({
  dishes,
  categories,
  lockScroll,
  onClose,
  onOpenDish,
}: {
  dishes: PublicMenuDish[];
  categories: PublicMenuCategory[];
  lockScroll: boolean;
  onClose: () => void;
  onOpenDish: (dish: PublicMenuDish) => void;
}) {
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  useScrollLock(lockScroll);

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const query = normalizeMenuSearch(text);
  const groups = query
    ? categories
        .map((category) => ({
          category,
          items: dishes
            .filter(
              (dish) =>
                dish.categoryId === category.id &&
                normalizeMenuSearch(`${dish.name} ${dish.description ?? ""}`).includes(query),
            )
            .sort((left, right) => left.sortOrder - right.sortOrder),
        }))
        .filter(({ items }) => items.length > 0)
    : [];

  return (
    <section className="search" role="dialog" aria-modal="true" aria-label="Поиск">
      <div className="search-bar">
        <Search size={20} strokeWidth={ICON_STROKE} aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Блюдо или ингредиент"
          aria-label="Поиск блюд"
          autoComplete="off"
        />
        <button type="button" className="link" onClick={onClose}>
          Отмена
        </button>
      </div>
      <div className="search-res">
        {!query ? (
          <p className="search-hint">Введите название блюда или ингредиент.</p>
        ) : groups.length ? (
          groups.map(({ category, items }) => (
            <div key={category.id}>
              <p className="grp">{category.name}</p>
              {items.map((dish) => (
                <DishRow
                  key={dish.id}
                  dish={dish}
                  layout={dish.imageUrl ? "tile" : "row"}
                  interactive
                  onOpen={() => onOpenDish(dish)}
                  control={null}
                  query={foldSearch(text.trim())}
                  showDescription
                />
              ))}
            </div>
          ))
        ) : (
          <p className="none">Ничего не нашли по запросу «{text.trim()}»</p>
        )}
      </div>
    </section>
  );
}
