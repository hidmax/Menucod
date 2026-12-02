"use client";

import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, GripVertical, Pencil, Plus, Trash2 } from "lucide-react";
import Image from "next/image";

import { MenuCategoryIcon } from "@/components/menu/menu-icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Hint } from "@/components/ui/hint";
import { cx } from "@/lib/cx";

import { categoryDndId, type DragKind, type MenuCategory } from "./types";

function CategoryIconView({ category }: { category: MenuCategory }) {
  return (
    <span
      className={cx(
        "flex size-8 shrink-0 items-center justify-center text-fg",
        !category.iconImageUrl && "rounded-full bg-primary-soft",
      )}
    >
      {category.iconImageUrl ? (
        <Image src={category.iconImageUrl} alt="" width={32} height={32} unoptimized />
      ) : (
        <MenuCategoryIcon iconKey={category.iconKey} className="size-4" />
      )}
    </span>
  );
}

const TOOL_BUTTON =
  "inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted transition-colors hover:bg-raised hover:text-fg disabled:opacity-30";

function CategoryRow({
  category,
  index,
  total,
  selected,
  locked,
  dragKind,
  onSelect,
  onEdit,
  onDelete,
  onMove,
}: {
  category: MenuCategory;
  index: number;
  total: number;
  selected: boolean;
  locked: boolean;
  dragKind: DragKind;
  onSelect: () => void;
  onEdit: () => void;
  onDelete: () => void;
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
    isOver,
  } = useSortable({
    id: categoryDndId(category.id),
    data: { type: "category", id: category.id },
    disabled: locked,
  });
  const dropTarget = isOver && dragKind === "dish";

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cx(
        "rounded-xl border px-1.5 py-1.5 transition-colors",
        selected ? "border-primary/60 bg-primary-soft" : "border-transparent hover:bg-surface-2",
        dropTarget && "border-warn bg-warn-soft",
        isDragging && "opacity-40",
      )}
    >
      <div className="flex items-center gap-1.5">
        <button
          ref={setActivatorNodeRef}
          type="button"
          disabled={locked}
          aria-label={`Перетащить раздел «${category.name}»`}
          title="Потяните, чтобы изменить позицию"
          className="flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-faint hover:text-fg active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40"
          {...attributes}
          {...listeners}
        >
          <GripVertical aria-hidden="true" className="size-4" />
        </button>
        <span
          aria-label={`Номер раздела: ${index + 1}`}
          className="w-5 shrink-0 text-center text-xs font-semibold text-faint tabular-nums"
        >
          {index + 1}
        </span>
        <button
          type="button"
          onClick={onSelect}
          aria-current={selected ? "true" : undefined}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg py-1 text-left"
        >
          <CategoryIconView category={category} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-fg">{category.name}</span>
            {!category.isActive ? <span className="block text-[11px] text-warn">скрыт</span> : null}
          </span>
          <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted tabular-nums">
            {category.dishCount}
          </span>
        </button>
      </div>
      {selected ? (
        <div className="mt-1 flex flex-wrap items-center justify-end gap-0.5 border-t border-line/60 pt-1">
          <button
            type="button"
            disabled={locked || index === 0}
            onClick={() => onMove(-1)}
            aria-label={`Поднять раздел ${category.name} выше`}
            className={TOOL_BUTTON}
          >
            <ArrowUp aria-hidden="true" className="size-3.5" />
          </button>
          <button
            type="button"
            disabled={locked || index === total - 1}
            onClick={() => onMove(1)}
            aria-label={`Опустить раздел ${category.name} ниже`}
            className={TOOL_BUTTON}
          >
            <ArrowDown aria-hidden="true" className="size-3.5" />
          </button>
          <button
            type="button"
            disabled={locked}
            onClick={onEdit}
            aria-label={`Настройки раздела ${category.name}`}
            className={TOOL_BUTTON}
          >
            <Pencil aria-hidden="true" className="size-3.5" />
            Настройки
          </button>
          <button
            type="button"
            disabled={locked}
            onClick={onDelete}
            aria-label={`Удалить раздел ${category.name}`}
            title="Удалить раздел"
            className={cx(TOOL_BUTTON, "hover:bg-danger-soft hover:text-danger")}
          >
            <Trash2 aria-hidden="true" className="size-3.5" />
          </button>
        </div>
      ) : null}
    </li>
  );
}

export function CategoryPanel({
  categories,
  selectedCategoryId,
  totalDishes,
  locked,
  dragKind,
  onSelect,
  onAdd,
  onEdit,
  onDelete,
  onMove,
}: {
  categories: MenuCategory[];
  /** undefined — ничего не выбрано; null — выбраны все блюда. */
  selectedCategoryId: string | null | undefined;
  totalDishes: number;
  locked: boolean;
  dragKind: DragKind;
  onSelect: (id: string | null) => void;
  onAdd: () => void;
  onEdit: (category: MenuCategory) => void;
  onDelete: (category: MenuCategory) => void;
  onMove: (categoryId: string, direction: -1 | 1) => void;
}) {
  return (
    <Card className="flex min-w-0 flex-col gap-3 !p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 font-semibold text-fg">
            Разделы
            <Hint>
              Номер — порядок в меню для гостей. Потяните ⋮⋮, чтобы поменять раздел местами, или
              перетащите на раздел блюдо — оно перейдёт туда. «Добавить» создаёт раздел в начале
              меню, его можно переместить.
            </Hint>
          </h2>
          <p className="text-xs text-muted">В меню · {categories.length}</p>
        </div>
        <Button size="sm" variant="primary" disabled={locked} onClick={onAdd}>
          <Plus aria-hidden="true" className="size-4" />
          Добавить
        </Button>
      </div>
      <button
        type="button"
        onClick={() => onSelect(null)}
        aria-current={selectedCategoryId === null ? "true" : undefined}
        className={cx(
          "flex items-center justify-between rounded-xl border px-3 py-2 text-left text-sm transition-colors",
          selectedCategoryId === null
            ? "border-primary/60 bg-primary-soft text-fg"
            : "border-transparent text-muted hover:bg-surface-2 hover:text-fg",
        )}
      >
        Все блюда
        <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs tabular-nums">
          {totalDishes}
        </span>
      </button>
      <SortableContext
        items={categories.map(({ id }) => categoryDndId(id))}
        strategy={verticalListSortingStrategy}
      >
        <ul className="flex max-h-[26rem] flex-col gap-0.5 overflow-y-auto xl:max-h-[calc(100dvh-22rem)]">
          {categories.map((category, index) => (
            <CategoryRow
              key={category.id}
              category={category}
              index={index}
              total={categories.length}
              selected={selectedCategoryId === category.id}
              locked={locked}
              dragKind={dragKind}
              onSelect={() => onSelect(category.id)}
              onEdit={() => onEdit(category)}
              onDelete={() => onDelete(category)}
              onMove={(direction) => onMove(category.id, direction)}
            />
          ))}
        </ul>
      </SortableContext>
      {categories.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line-strong px-3 py-4 text-center text-sm text-muted">
          Разделов пока нет. Нажмите «Добавить», например «Завтраки».
        </p>
      ) : null}
    </Card>
  );
}
