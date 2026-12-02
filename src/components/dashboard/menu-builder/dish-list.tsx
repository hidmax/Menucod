"use client";

import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowUp,
  CircleAlert,
  GripVertical,
  ImageOff,
  Plus,
  Search,
} from "lucide-react";
import Image from "next/image";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox, TextInput } from "@/components/ui/field";
import { Hint } from "@/components/ui/hint";
import { cx } from "@/lib/cx";

import { hasNoPrice, pluralize, priceLabel } from "./format";
import { dishDndId, type MenuCategory, type MenuDish } from "./types";

function DishRow({
  dish,
  position,
  total,
  selected,
  canReorder,
  locked,
  stopPending,
  showCategory,
  onSelect,
  onToggleStop,
  onMove,
}: {
  dish: MenuDish;
  /** Порядковый номер в разделе; null, если номера не показываются. */
  position: number | null;
  total: number;
  selected: boolean;
  canReorder: boolean;
  locked: boolean;
  stopPending: boolean;
  showCategory: boolean;
  onSelect: () => void;
  onToggleStop: () => void;
  onMove: (direction: -1 | 1) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: dishDndId(dish.id),
    data: { type: "dish", id: dish.id, categoryId: dish.categoryId },
    disabled: locked,
  });
  const noPrice = hasNoPrice(dish);

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cx(
        "group flex flex-wrap items-center gap-1.5 rounded-xl border px-1.5 py-1.5 transition-colors",
        selected ? "border-primary/60 bg-primary-soft" : "border-transparent hover:bg-surface-2",
        isDragging && "opacity-40",
      )}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        disabled={locked}
        aria-label={`Перетащить блюдо «${dish.name}»`}
        title={
          canReorder
            ? "Потяните, чтобы изменить позицию или перенести в другой раздел"
            : "Перенести в другой раздел"
        }
        className="flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-faint hover:text-fg active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40"
        {...attributes}
        {...listeners}
      >
        <GripVertical aria-hidden="true" className="size-4" />
      </button>
      {position !== null ? (
        <span
          aria-label={`Позиция ${position}`}
          className="w-6 shrink-0 text-center text-xs font-semibold text-faint tabular-nums"
        >
          {position}
        </span>
      ) : null}
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? "true" : undefined}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-0.5 text-left"
      >
        <span className="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md border border-line bg-canvas">
          {dish.imageUrl ? (
            <Image
              src={dish.imageUrl}
              alt=""
              fill
              unoptimized
              sizes="48px"
              className="object-cover"
            />
          ) : (
            <ImageOff aria-hidden="true" className="size-4 text-faint" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-fg">{dish.name}</span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            {noPrice ? (
              <span className="inline-flex items-center gap-1 font-medium text-warn">
                <CircleAlert aria-hidden="true" className="size-3.5" />
                Без цены
              </span>
            ) : (
              <span className="text-muted">{priceLabel(dish)}</span>
            )}
            {showCategory ? <span className="text-faint">· {dish.category.name}</span> : null}
          </span>
        </span>
      </button>
      <div className="flex shrink-0 items-center gap-1">
        <label
          className={cx(
            "flex cursor-pointer flex-col items-center gap-0.5 px-1 text-[10px] leading-none",
            dish.inStopList ? "font-semibold text-warn" : "text-faint",
            (locked || stopPending) && "pointer-events-none opacity-50",
          )}
          title="Стоп-лист: блюдо скрыто из меню для гостей"
        >
          <span className="relative inline-flex h-4 w-7">
            <input
              type="checkbox"
              checked={dish.inStopList}
              disabled={locked || stopPending}
              onChange={onToggleStop}
              aria-label={`Стоп-лист: ${dish.name}`}
              className="peer sr-only"
            />
            <span className="absolute inset-0 rounded-full bg-line-strong transition-colors peer-checked:bg-warn peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary-hover" />
            <span className="absolute top-0.5 left-0.5 size-3 rounded-full bg-white transition-transform peer-checked:translate-x-3" />
          </span>
          Стоп
        </label>
      </div>
      {canReorder && selected ? (
        <div className="flex w-full items-center justify-end gap-0.5 border-t border-line/60 pt-1">
          <button
            type="button"
            disabled={locked || (position !== null && position <= 1)}
            onClick={() => onMove(-1)}
            aria-label={`Поднять блюдо ${dish.name} выше`}
            className="inline-flex size-7 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-fg disabled:opacity-30"
          >
            <ArrowUp aria-hidden="true" className="size-3.5" />
          </button>
          <button
            type="button"
            disabled={locked || (position !== null && position >= total)}
            onClick={() => onMove(1)}
            aria-label={`Опустить блюдо ${dish.name} ниже`}
            className="inline-flex size-7 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-fg disabled:opacity-30"
          >
            <ArrowDown aria-hidden="true" className="size-3.5" />
          </button>
        </div>
      ) : null}
    </li>
  );
}

export function DishList({
  dishes,
  category,
  canReorder,
  selectedDishId,
  creating,
  locked,
  pendingStopIds,
  query,
  stopOnly,
  onQuery,
  onStopOnly,
  onSelect,
  onAdd,
  onToggleStop,
  onMove,
}: {
  dishes: MenuDish[];
  category: MenuCategory | null;
  canReorder: boolean;
  selectedDishId: string | null;
  creating: boolean;
  locked: boolean;
  pendingStopIds: string[];
  query: string;
  stopOnly: boolean;
  onQuery: (value: string) => void;
  onStopOnly: (value: boolean) => void;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onToggleStop: (dish: MenuDish) => void;
  onMove: (dishId: string, direction: -1 | 1) => void;
}) {
  const noPriceCount = dishes.filter(hasNoPrice).length;
  return (
    <Card className="flex min-w-0 flex-col gap-3 !p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 font-semibold text-fg">
            Блюда
            <Hint>
              Потяните ⋮⋮ слева, чтобы изменить позицию блюда в разделе, или перетащите его на
              другой раздел слева. Оранжевый маркер «Без цены» — гости увидят «Уточняйте у
              официанта». Переключатель «Стоп» мгновенно скрывает блюдо из меню.
            </Hint>
          </h2>
          <p className="truncate text-xs text-muted">
            {category ? category.name : "Все разделы"} · {dishes.length}{" "}
            {pluralize(dishes.length, "блюдо", "блюда", "блюд")}
          </p>
        </div>
        <Button variant="primary" size="sm" disabled={locked || creating} onClick={onAdd}>
          <Plus aria-hidden="true" className="size-4" />
          Добавить
        </Button>
      </div>
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint"
        />
        <TextInput
          type="search"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder="Поиск блюд"
          aria-label="Поиск блюд"
          className="pl-9"
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Checkbox
          label="Только стоп-лист"
          checked={stopOnly}
          onChange={(event) => onStopOnly(event.target.checked)}
        />
        {noPriceCount > 0 ? (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-warn">
            <CircleAlert aria-hidden="true" className="size-3.5" />
            Без цены: {noPriceCount}
          </span>
        ) : null}
      </div>
      <SortableContext
        items={dishes.map(({ id }) => dishDndId(id))}
        strategy={verticalListSortingStrategy}
      >
        <ul className="flex max-h-[28rem] flex-col gap-0.5 overflow-y-auto xl:max-h-[calc(100dvh-24rem)]">
          {dishes.map((dish, index) => (
            <DishRow
              key={dish.id}
              dish={dish}
              position={category ? index + 1 : null}
              total={dishes.length}
              selected={selectedDishId === dish.id}
              canReorder={canReorder}
              locked={locked}
              stopPending={pendingStopIds.includes(dish.id)}
              showCategory={!category}
              onSelect={() => onSelect(dish.id)}
              onToggleStop={() => onToggleStop(dish)}
              onMove={(direction) => onMove(dish.id, direction)}
            />
          ))}
        </ul>
      </SortableContext>
      {dishes.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line-strong px-3 py-6 text-center text-sm text-muted">
          {query || stopOnly
            ? "По этим условиям блюд нет."
            : "В этом разделе пока нет блюд. Нажмите «Добавить»."}
        </p>
      ) : null}
    </Card>
  );
}
