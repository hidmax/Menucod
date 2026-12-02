"use client";

import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  pointerWithin,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { CircleHelp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { LiveMenuPreview } from "@/components/menu/live-menu-preview";
import { Callout } from "@/components/ui/callout";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/modal";
import { normalizeMenuSearch } from "@/lib/menu/money";
import type { MenuOptions } from "@/lib/menu/options";
import type {
  PreviewFocus,
  PublicMenuCategory,
  PublicMenuTheme,
  PublicMenuVenue,
} from "@/lib/menu/public-types";

import { CategoryForm } from "./category-form";
import { CategoryPanel } from "./category-panel";
import { DishForm } from "./dish-form";
import { DishList } from "./dish-list";
import type { DragKind, MenuCategory, MenuDish } from "./types";

export type { MenuCategory, MenuDish } from "./types";

type MenuBuilderProps = {
  venueId: string;
  initialCategories: MenuCategory[];
  initialDishes: MenuDish[];
  initialOptions: MenuOptions;
  locked: boolean;
  subscriptionStatus: string | null;
  previewVenue: PublicMenuVenue;
  previewTheme: PublicMenuTheme;
};

/** Что открыто в основной части экрана. На широком экране «empty» показывает только разделы и превью. */
type MainView =
  | { kind: "empty" }
  | { kind: "dishes" }
  | { kind: "dish"; dishId: string | null }
  | { kind: "category"; categoryId: string | null };

const WIDE_QUERY = "(min-width: 1280px)";

function useIsWide(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const media = window.matchMedia(WIDE_QUERY);
      media.addEventListener("change", notify);
      return () => media.removeEventListener("change", notify);
    },
    () => window.matchMedia(WIDE_QUERY).matches,
    () => true,
  );
}

/** Раздел перетаскивают только среди разделов; блюдо — по блюдам и по разделам (перенос). */
const collisionDetection: CollisionDetection = (args) => {
  const kind = args.active.data.current?.type;
  const containers =
    kind === "dish"
      ? args.droppableContainers
      : args.droppableContainers.filter((container) => container.data.current?.type === "category");
  const hits = pointerWithin({ ...args, droppableContainers: containers });
  return hits.length ? hits : closestCenter({ ...args, droppableContainers: containers });
};

export function MenuBuilder({
  venueId,
  initialCategories,
  initialDishes,
  initialOptions,
  locked,
  subscriptionStatus,
  previewVenue,
  previewTheme,
}: MenuBuilderProps) {
  const router = useRouter();
  const isWide = useIsWide();
  const [categories, setCategories] = useState(initialCategories);
  const [dishes, setDishes] = useState(initialDishes);
  const options = initialOptions;
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [main, setMain] = useState<MainView>({ kind: "empty" });
  const [previewFocus, setPreviewFocus] = useState<PreviewFocus | undefined>(undefined);
  const [query, setQuery] = useState("");
  const [stopOnly, setStopOnly] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingStopIds, setPendingStopIds] = useState<string[]>([]);
  const [dragKind, setDragKind] = useState<DragKind>(null);
  const [dragLabel, setDragLabel] = useState("");
  const [categoryToDelete, setCategoryToDelete] = useState<MenuCategory | null>(null);
  const [deleting, setDeleting] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const selectedCategory = categories.find(({ id }) => id === selectedCategoryId) ?? null;
  const visibleDishes = useMemo(() => {
    const normalized = normalizeMenuSearch(query);
    return dishes
      .filter((dish) => {
        if (selectedCategoryId && dish.categoryId !== selectedCategoryId) return false;
        if (stopOnly && !dish.inStopList) return false;
        return (
          !normalized ||
          normalizeMenuSearch(`${dish.name} ${dish.description ?? ""}`).includes(normalized)
        );
      })
      .sort((left, right) => left.sortOrder - right.sortOrder);
  }, [dishes, query, selectedCategoryId, stopOnly]);

  const canReorderDishes = Boolean(selectedCategoryId) && !query.trim() && !stopOnly;
  const overlayOpen = !isWide && (main.kind === "dish" || main.kind === "category");
  const showList = !isWide || main.kind === "dishes";
  const formCategory =
    main.kind === "category" && main.categoryId
      ? (categories.find(({ id }) => id === main.categoryId) ?? null)
      : null;

  const previewCategories = useMemo<PublicMenuCategory[]>(
    () =>
      categories
        .filter((category) => category.isActive)
        .map(({ id, name, iconKey, iconImageUrl, sortOrder }) => ({
          id,
          name,
          iconKey,
          iconImageUrl,
          sortOrder,
        })),
    [categories],
  );
  const previewDishes = useMemo(() => {
    const active = new Set(previewCategories.map(({ id }) => id));
    return dishes.filter((dish) => active.has(dish.categoryId));
  }, [dishes, previewCategories]);

  useEffect(() => {
    if (!overlayOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMain({ kind: "dishes" });
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [overlayOpen]);

  function focusPreview(categoryId: string | null, dishId: string | null = null) {
    setPreviewFocus((current) => ({ token: (current?.token ?? 0) + 1, categoryId, dishId }));
  }

  function selectCategory(categoryId: string | null) {
    setSelectedCategoryId(categoryId);
    setMain({ kind: "dishes" });
    focusPreview(categoryId);
  }

  function openDish(dish: MenuDish) {
    setMain({ kind: "dish", dishId: dish.id });
    focusPreview(dish.categoryId, dish.id);
  }

  function openNewDish() {
    setMain({ kind: "dish", dishId: null });
    focusPreview(selectedCategoryId);
  }

  function closeMain() {
    setMain({ kind: "dishes" });
    focusPreview(selectedCategoryId);
  }

  function addCategory() {
    setMain({ kind: "category", categoryId: null });
  }

  function editCategory(category: MenuCategory) {
    setSelectedCategoryId(category.id);
    setMain({ kind: "category", categoryId: category.id });
  }

  async function refreshDishes() {
    const response = await fetch(`/api/dashboard/venues/${encodeURIComponent(venueId)}/dishes`, {
      cache: "no-store",
    });
    const result = await response.json().catch(() => null);
    if (response.ok && Array.isArray(result?.data)) setDishes(result.data);
  }

  async function refreshCategories() {
    const response = await fetch(
      `/api/dashboard/venues/${encodeURIComponent(venueId)}/categories`,
      { cache: "no-store" },
    );
    const result = await response.json().catch(() => null);
    if (response.ok && Array.isArray(result?.data)) {
      setCategories(
        result.data.map(
          (category: Omit<MenuCategory, "dishCount"> & { _count: { dishes: number } }) => ({
            id: category.id,
            name: category.name,
            iconKey: category.iconKey,
            iconImageKey: category.iconImageKey,
            iconImageUrl: category.iconImageUrl,
            sortOrder: category.sortOrder,
            isActive: category.isActive,
            dishCount: category._count.dishes,
          }),
        ),
      );
    }
  }

  async function toggleStopList(dish: MenuDish) {
    if (locked || pendingStopIds.includes(dish.id)) return;
    setError("");
    setNotice("");
    setPendingStopIds((current) => [...current, dish.id]);
    setDishes((current) =>
      current.map((item) =>
        item.id === dish.id ? { ...item, inStopList: !dish.inStopList } : item,
      ),
    );
    try {
      const response = await fetch(
        `/api/dashboard/venues/${encodeURIComponent(venueId)}/dishes/${encodeURIComponent(dish.id)}/stop-list`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ inStopList: !dish.inStopList }),
        },
      );
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Не удалось изменить стоп-лист.");
      setDishes((current) =>
        current.map((item) =>
          item.id === dish.id ? { ...item, inStopList: result.data.inStopList } : item,
        ),
      );
    } catch (toggleError) {
      setDishes((current) =>
        current.map((item) =>
          item.id === dish.id ? { ...item, inStopList: dish.inStopList } : item,
        ),
      );
      setError(toggleError instanceof Error ? toggleError.message : "Не удалось изменить блюдо.");
    } finally {
      setPendingStopIds((current) => current.filter((id) => id !== dish.id));
    }
  }

  async function reorderCategories(nextCategories: MenuCategory[]) {
    const previous = categories;
    setCategories(nextCategories);
    setError("");
    try {
      const response = await fetch(
        `/api/dashboard/venues/${encodeURIComponent(venueId)}/categories/reorder`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ categoryIds: nextCategories.map(({ id }) => id) }),
        },
      );
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Не удалось изменить порядок разделов.");
    } catch (reorderError) {
      setCategories(previous);
      setError(reorderError instanceof Error ? reorderError.message : "Ошибка сортировки.");
    }
  }

  async function reorderDishes(orderedIds: string[]) {
    if (!selectedCategoryId || locked) return;
    const previous = dishes;
    const sortOrderById = new Map(orderedIds.map((id, position) => [id, position * 10]));
    setDishes((current) =>
      current.map((dish) => {
        const sortOrder = sortOrderById.get(dish.id);
        return sortOrder === undefined ? dish : { ...dish, sortOrder };
      }),
    );
    setError("");
    try {
      const response = await fetch(
        `/api/dashboard/venues/${encodeURIComponent(venueId)}/dishes/reorder`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ categoryId: selectedCategoryId, dishIds: orderedIds }),
        },
      );
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Не удалось изменить порядок блюд.");
      focusPreview(selectedCategoryId);
    } catch (reorderError) {
      setDishes(previous);
      setError(reorderError instanceof Error ? reorderError.message : "Ошибка сортировки.");
    }
  }

  function moveCategoryStep(categoryId: string, direction: -1 | 1) {
    if (locked) return;
    const index = categories.findIndex(({ id }) => id === categoryId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= categories.length) return;
    void reorderCategories(arrayMove(categories, index, target));
  }

  function moveDishStep(dishId: string, direction: -1 | 1) {
    if (!canReorderDishes || locked) return;
    const ids = visibleDishes.map(({ id }) => id);
    const index = ids.indexOf(dishId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ids.length) return;
    void reorderDishes(arrayMove(ids, index, target));
  }

  async function moveDishToCategory(dishId: string, categoryId: string) {
    if (locked) return;
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/dashboard/venues/${encodeURIComponent(venueId)}/dishes/${encodeURIComponent(dishId)}/move`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ categoryId }),
        },
      );
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Не удалось перенести блюдо.");
      await Promise.all([refreshDishes(), refreshCategories()]);
      if (main.kind === "dish" && main.dishId === dishId) setMain({ kind: "dishes" });
      const target = categories.find(({ id }) => id === categoryId);
      setNotice(target ? `Блюдо перенесено в раздел «${target.name}».` : "Блюдо перенесено.");
      router.refresh();
    } catch (moveError) {
      setError(moveError instanceof Error ? moveError.message : "Не удалось перенести блюдо.");
    }
  }

  function handleDragStart(event: DragStartEvent) {
    const data = event.active.data.current as { type?: DragKind; id?: string } | undefined;
    setDragKind(data?.type ?? null);
    setDragLabel(
      data?.type === "category"
        ? (categories.find(({ id }) => id === data.id)?.name ?? "")
        : (dishes.find(({ id }) => id === data?.id)?.name ?? ""),
    );
  }

  function handleDragEnd(event: DragEndEvent) {
    setDragKind(null);
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = active.data.current as { type?: DragKind; id: string; categoryId?: string };
    const to = over.data.current as { type?: DragKind; id: string; categoryId?: string };

    if (from.type === "category" && to.type === "category") {
      const oldIndex = categories.findIndex(({ id }) => id === from.id);
      const newIndex = categories.findIndex(({ id }) => id === to.id);
      if (oldIndex >= 0 && newIndex >= 0) {
        void reorderCategories(arrayMove(categories, oldIndex, newIndex));
      }
    } else if (from.type === "dish" && to.type === "dish") {
      if (!canReorderDishes) return;
      const ids = visibleDishes.map(({ id }) => id);
      const oldIndex = ids.indexOf(from.id);
      const newIndex = ids.indexOf(to.id);
      if (oldIndex >= 0 && newIndex >= 0) void reorderDishes(arrayMove(ids, oldIndex, newIndex));
    } else if (from.type === "dish" && to.type === "category") {
      if (to.id !== from.categoryId) void moveDishToCategory(from.id, to.id);
    }
  }

  async function categorySaved(id: string) {
    await refreshCategories();
    setSelectedCategoryId(id);
    setMain({ kind: "dishes" });
    setNotice("Раздел сохранён.");
    focusPreview(id);
    router.refresh();
  }

  function requestDeleteCategory(category: MenuCategory) {
    if (category.dishCount > 0) {
      setNotice("");
      setError(
        `В разделе «${category.name}» есть блюда (${category.dishCount}). Сначала перенесите их в другой раздел или удалите.`,
      );
      return;
    }
    setError("");
    setCategoryToDelete(category);
  }

  async function deleteCategory() {
    if (!categoryToDelete) return;
    setDeleting(true);
    setError("");
    try {
      const response = await fetch(
        `/api/dashboard/venues/${encodeURIComponent(venueId)}/categories/${encodeURIComponent(categoryToDelete.id)}`,
        { method: "DELETE" },
      );
      const result = response.status === 204 ? null : await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Не удалось удалить раздел.");
      const remaining = categories.filter(({ id }) => id !== categoryToDelete.id);
      setCategories(remaining);
      if (selectedCategoryId === categoryToDelete.id) {
        setSelectedCategoryId(remaining[0]?.id ?? null);
      }
      setMain({ kind: "dishes" });
      setNotice("Раздел удалён.");
      router.refresh();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Не удалось удалить раздел.");
    } finally {
      setDeleting(false);
      setCategoryToDelete(null);
    }
  }

  async function saveDish(id: string, categoryId: string) {
    await Promise.all([refreshDishes(), refreshCategories()]);
    setSelectedCategoryId(categoryId);
    setMain({ kind: "dish", dishId: id });
    setNotice("Блюдо сохранено.");
    focusPreview(categoryId, id);
    router.refresh();
  }

  function removeDish(id: string) {
    const deletedDish = dishes.find((dish) => dish.id === id);
    setDishes((current) => current.filter((dish) => dish.id !== id));
    if (deletedDish) {
      setCategories((current) =>
        current.map((category) =>
          category.id === deletedDish.categoryId
            ? { ...category, dishCount: Math.max(0, category.dishCount - 1) }
            : category,
        ),
      );
    }
    setMain({ kind: "dishes" });
    focusPreview(selectedCategoryId);
    setNotice("Блюдо удалено.");
    router.refresh();
  }

  const form =
    main.kind === "dish" ? (
      <DishForm
        key={main.dishId ?? "new"}
        venueId={venueId}
        dish={main.dishId ? (dishes.find(({ id }) => id === main.dishId) ?? null) : null}
        categories={categories}
        defaultCategoryId={selectedCategoryId}
        options={options}
        locked={locked}
        onSaved={saveDish}
        onDeleted={removeDish}
        onCancel={closeMain}
      />
    ) : main.kind === "category" ? (
      <CategoryForm
        key={main.categoryId ?? "new"}
        venueId={venueId}
        theme={previewTheme}
        category={formCategory}
        locked={locked}
        onSaved={categorySaved}
        onCancel={closeMain}
      />
    ) : null;

  const selectedDishId = main.kind === "dish" ? main.dishId : null;

  return (
    <div className="flex flex-col gap-4 pb-20 xl:pb-0">
      {locked ? (
        <Callout
          tone={subscriptionStatus === "SUSPENDED" ? "danger" : "warn"}
          title="Редактирование меню заблокировано"
        >
          {subscriptionStatus === "GRACE"
            ? "Идёт льготный период: меню доступно гостям, но менять его нельзя. Оплатите подписку, чтобы продолжить."
            : "Подписка заведения приостановлена, меню скрыто от гостей. Оплатите подписку, чтобы продолжить."}
        </Callout>
      ) : null}
      {error ? <Callout tone="danger">{error}</Callout> : null}
      {notice ? <Callout tone="ok">{notice}</Callout> : null}

      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setDragKind(null)}
      >
        <div className="grid gap-4 xl:grid-cols-[300px_minmax(0,1fr)_380px] xl:items-start">
          <CategoryPanel
            categories={categories}
            selectedCategoryId={main.kind === "empty" ? undefined : selectedCategoryId}
            totalDishes={dishes.length}
            locked={locked}
            dragKind={dragKind}
            onSelect={selectCategory}
            onAdd={addCategory}
            onEdit={editCategory}
            onDelete={requestDeleteCategory}
            onMove={moveCategoryStep}
          />

          <div className="flex min-w-0 flex-col gap-4">
            {showList ? (
              <DishList
                dishes={visibleDishes}
                category={selectedCategory}
                canReorder={canReorderDishes}
                selectedDishId={selectedDishId}
                creating={main.kind === "dish" && main.dishId === null}
                locked={locked}
                pendingStopIds={pendingStopIds}
                query={query}
                stopOnly={stopOnly}
                onQuery={setQuery}
                onStopOnly={setStopOnly}
                onSelect={(id) => {
                  const dish = dishes.find((item) => item.id === id);
                  if (dish) openDish(dish);
                }}
                onAdd={openNewDish}
                onToggleStop={(dish) => void toggleStopList(dish)}
                onMove={moveDishStep}
              />
            ) : null}

            {isWide && form ? <Card className="min-w-0">{form}</Card> : null}

            {isWide && main.kind === "empty" ? (
              <Card className="flex min-h-48 flex-col items-center justify-center gap-2 text-center">
                <span className="inline-flex size-10 items-center justify-center rounded-full bg-surface-2 text-faint">
                  <CircleHelp aria-hidden="true" className="size-5" />
                </span>
                <h2 className="font-semibold text-fg">Выберите раздел</h2>
                <p className="max-w-sm text-sm text-muted">
                  Нажмите раздел слева, чтобы увидеть блюда. Справа — меню глазами гостя.
                </p>
              </Card>
            ) : null}
          </div>

          <LiveMenuPreview
            venue={previewVenue}
            categories={previewCategories}
            dishes={previewDishes}
            theme={previewTheme}
            options={options}
            previewFocus={previewFocus}
            floatingTrigger
          />
        </div>
        <DragOverlay dropAnimation={null}>
          {dragKind ? (
            <div className="max-w-64 truncate rounded-xl border border-primary bg-raised px-3 py-2 text-sm font-medium text-fg shadow-2xl">
              {dragLabel}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {overlayOpen && form ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={main.kind === "category" ? "Настройки раздела" : "Карточка блюда"}
          className="fixed inset-0 z-50 overflow-y-auto bg-canvas p-4"
        >
          <div className="mx-auto max-w-2xl pb-8">{form}</div>
        </div>
      ) : null}

      {categoryToDelete ? (
        <ConfirmDialog
          title="Удалить раздел?"
          message={`Раздел «${categoryToDelete.name}» исчезнет из меню. Это нельзя отменить.`}
          confirmLabel="Удалить"
          pending={deleting}
          onConfirm={() => void deleteCategory()}
          onCancel={() => setCategoryToDelete(null)}
        />
      ) : null}
    </div>
  );
}
